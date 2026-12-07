// tests-scan.mjs —— 测试设计的取事实：项目里的测试文件、每个文件读得出的用例、标的规则、提到的需求编号，再归成层
// （第五期测试契约 docs/readable-spec/phase5-test-contract.md A、B 两节；需求 REQ-DOC-008；名字是架构稿 §12 早就留好的）。
// 为什么有它：接手团队里有 3 个测试，要知道这套测试分几层、各怎么跑、每条需求与每条算法规则由哪些测试守着、哪些没有。
// 下游实数（2026-12-07）：后端测试文件 279 个、前端 211 个，提到规则编号的 84 个。
// 测试文件怎么认、走文件跳过哪些目录、规则标签怎么扫，都用 .claude/scripts/lib/design-rules.mjs（与 design-trace、算法设计那一份同一份实现），
// 不在它那张代码扩展名表里的不算；项目在 git 仓库里时只认 git 认的那批文件（testFiles），不在才照它遍历；配置的 ignore 不管这一份——默认的 ignore 本来就把测试目录排掉了。用例只在 code-lex.mjs 切出的
// 「代码」上找（字符串与注释已抹成空格），不另写第三个词法。分层是项目判断，由 notes 读好、校验过交进来，这里不 import notes
// （架构稿 §3：事实不掺 AI 的话）。一个测试文件都没有时交回 null：这个项目没有测试设计这一份。输出排好序，两次逐字节相同。
import { spawnSync } from 'node:child_process';
import { lstatSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { cmp } from '../model.mjs';
import { split, Unclosed } from './code-lex.mjs';
import { assignTests } from '../test-map.mjs';
import { CODE_EXT, SKIP_ANY, SKIP_ROOT, isTestFile, listFiles, scanTags } from '../../lib/design-rules.mjs';

// kind 照扩展名认（B 节）；别的扩展名（.go、.java、.ps1 一类）是 other，与 shell 一样读不出用例。
const KIND = { '.py': 'pytest', '.js': 'js', '.mjs': 'js', '.cjs': 'js', '.ts': 'js', '.tsx': 'js', '.jsx': 'js', '.sh': 'shell' };

// pytest：照它不改配置时的认法（契约 B 节；python_functions 与 python_classes 取默认值，项目配置里改了这两项的不跟）。名字以 test 开头的
// def 与 async def（testFoo 也算）：顶格的算；直接写在类体那一级的也算，条件是这个类连同外面套着它的每一层类，名字以 Test 开头、或者基类列表里
// 有名字以 TestCase 结尾的（间接继承的认不出，不算；带 __init__ 的不细分，照算）；别的类里的、函数与方法里再套的不算。用例名与 pytest 的节点名
// 同一写法：类里的写成 类名::方法名，类套类一级一级用 :: 接上，顶格的只写函数名；行号是 def 那一行。
// 逐个逻辑行看缩进，只记 class 与 def 两种；括号没合上的、反斜杠续行的、多行字符串里的行不是新的一行。缩进宽度照 Python 的分词器：tab 补到 8 的倍数，
// 空格与 tab 混着写也比得对。类体那一级 = 类头之后第一条非空、非注释逻辑行的缩进，比它深的 def 不是方法，比它深的 class 也不往下认。
// 说不清的写法照 pytest 实际收不收：模块里 if / try 下面定义的是模块级的，pytest 收，算（类体里 if 下面的 pytest 也收，这里照上一句不算）；
// 装饰器不挡，只有末段叫 fixture 的（@pytest.fixture、@pytest_asyncio.fixture）是夹具，pytest 不收（_pytest/python.py 的 istestfunction），
// 不算——conftest 里常有叫 test_client 一类的夹具。
const PY_DEF = /^[ \t\f]*(?:async[ \t]+)?def[ \t]+([A-Za-z_\u0080-￿][\w\u0080-￿]*)/;
const PY_CLASS = /^[ \t\f]*class[ \t]+([A-Za-z_\u0080-￿][\w\u0080-￿]*)/;
const PY_FIXTURE = /^[ \t\f]*@[ \t]*(?:[A-Za-z_\u0080-￿][\w\u0080-￿]*[ \t]*\.[ \t]*)*fixture(?![\w\u0080-￿])/;
const PY_TESTCASE = /^(?:[A-Za-z_\u0080-￿][\w\u0080-￿]*\.)*[\w\u0080-￿]*TestCase$/;
function indentOf(line) {
  let w = 0;
  for (const c of line) { if (c === ' ') w++; else if (c === '\t') w += 8 - (w % 8); else if (c === '\f') w = 0; else break; }
  return w;
}
// 类头的基类列表：类名之后（跳过 3.12 的类型参数 [...]）那对圆括号里、顶层逗号隔开的一项项，去掉空白；metaclass=… 一类带等号的对不上 PY_TESTCASE。
// 在「代码」上数括号（串与注释已抹掉），跨行写的类头照样配得上。
function basesOf(o, p) {
  const skip = () => { while (/[\s\\]/.test(o[p] ?? '.')) p++; };
  const group = () => { const a = p + 1; for (let d = 0; p < o.length; p++) { if ('([{'.includes(o[p])) d++; else if (')]}'.includes(o[p]) && !--d) return o.slice(a, p++); } return ''; };
  skip(); if (o[p] === '[') group();
  skip(); if (o[p] !== '(') return [];
  const s = group(), out = [];
  for (let d = 0, a = 0, k = 0; k <= s.length; k++) {
    const c = s[k] ?? ',';
    if (c === ',' && !d) { out.push(s.slice(a, k).replace(/\s+/g, '')); a = k + 1; } else if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) d--;
  }
  return out;
}
function pyCases({ other: o, lits }) {
  const out = [], open = []; // open：套着这一行的 class / def，{ ind, name, ok（它与外面每一层都是认的测试类）, body（类体那一级） }
  let depth = 0, cont = false, li = 0, fix = false; // fix：紧挨着的装饰器里有夹具
  for (let s = 0, n = 1; s <= o.length; n++) {
    let e = o.indexOf('\n', s);
    if (e < 0) e = o.length;
    const line = o.slice(s, e);
    while (li < lits.length && lits[li].end <= s) li++;
    if (!depth && !cont && !(li < lits.length && lits[li].start < s) && line.trim()) {
      const ind = indentOf(line), d = PY_DEF.exec(line), c = d ? null : PY_CLASS.exec(line);
      while (open.length && open.at(-1).ind >= ind) open.pop();
      const top = open.at(-1);
      if (top && top.body === undefined) top.body = ind;
      const direct = !top || (top.ok && top.body === ind); // 模块级，或者正好在一个认的测试类的类体那一级
      if (d && direct && !fix && d[1].startsWith('test')) out.push({ name: [...open.map((x) => x.name), d[1]].join('::'), line: n });
      if (d) open.push({ ind, ok: false });
      else if (c) open.push({ ind, name: c[1], ok: direct && (c[1].startsWith('Test') || basesOf(o, s + c[0].length).some((b) => PY_TESTCASE.test(b))) });
      fix = /^[ \t\f]*@/.test(line) && (fix || PY_FIXTURE.test(line));
    }
    for (const ch of line) { if (ch === '(' || ch === '[' || ch === '{') depth++; else if ((ch === ')' || ch === ']' || ch === '}') && depth) depth--; }
    cont = /\\\r?$/.test(line);
    s = e + 1;
  }
  return out;
}

// js：it( / test( 与它们的 .only( .skip(，头一个参数整个是一个字面量字符串的（不带 ${…} 的模板字符串也算）；.each( 不认——用例名要到运行时才定。
// 在「代码」上找，字符串与注释里的 it( 已经抹掉了；用例名取字面量的原文，不还原转义。行号是 it / test 那个词所在的行。
const JS_CALL = /(?<![\w$.\u0080-￿])(?:it|test)\s*(?:\.\s*(?:only|skip)\s*)?\(\s*/g;
const interpolated = (s, a, b) => { for (let k = a; k < b; k++) { if (s[k] === '\\') k++; else if (s[k] === '$' && s[k + 1] === '{') return true; } return false; };
function jsCases(src, { other, byStart, lineAt }) {
  const out = [], tail = /\s*[,)]/y;
  for (const m of other.matchAll(JS_CALL)) {
    const l = byStart.get(m.index + m[0].length);
    if (!l || (src[l.start] === '`' && interpolated(src, l.bs, l.be))) continue;
    tail.lastIndex = l.end;
    if (tail.test(other)) out.push({ name: src.slice(l.bs, l.be), line: lineAt(m.index) });
  }
  return out;
}

// shell 与 other 读不出用例，是 null。词法切不动的（串没闭合，测试目录里故意写坏的夹具常这样）也按读不出算：
// 记进「读不出用例的文件」、看得见，不为一个夹具拦下整次生成。
function casesOf(file, kind, raw) {
  if (kind !== 'pytest' && kind !== 'js') return null;
  const src = raw.replace(/^﻿/, '');
  let sp;
  try { sp = split(file, src); } catch (e) { if (e instanceof Unclosed) return null; throw e; }
  return kind === 'pytest' ? pyCases(sp) : jsCases(src, sp);
}

// 需求编号只认人读版需求规格里有显式编号的块（锚点 req:<编号>；同一个编号再出现时锚点接 ~2，去掉），按在需求规格里出现的先后、去重。
const reqIdsOf = (spec) => [...new Set((spec?.blocks ?? []).filter((b) => b.anchor.startsWith('req:')).map((b) => b.anchor.slice(4).replace(/~\d+$/, '')))];
// 整词（B 节）：前后都不是字母、数字、_、-；几个编号在同一处都对得上时只算最长的——按长度从长到短排进交替式，同一个起点先试长的。
// 字母按英文字母算：中文里常紧贴着写（「覆盖REQ-A-01」），把汉字也算成字母就一个都认不出了。在正文全文里找，注释与字符串都算。
function reqMatcher(ids) {
  if (!ids.length) return null;
  const alt = [...ids].sort((a, b) => b.length - a.length || cmp(a, b)).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  return new RegExp(`(?<![A-Za-z0-9_-])(?:${alt})(?![A-Za-z0-9_-])`, 'g');
}

// 文件读不了的（文件或它所在的目录没有读权限，B 节）：cases 为 null、rules 与 reqs 为空数组，记进「读不出用例的文件」、页面上看得见，不让整次生成失败。
// 只兜读权限这一种，别的读错照常抛。
const noAccess = (e) => e?.code === 'EACCES' || e?.code === 'EPERM';

// 只算项目自己的文件（A 节）：root 在 git 工作树里时取 git 认的那批——已跟踪的，加上没跟踪、也没被 .gitignore 排掉的（ls-files -co
// --exclude-standard；-z 切分，不走 shell）。虚拟环境、.tox、构建产物这类被排掉的目录里的测试不算，入库的页面不随本机多出来的目录变。
// 登记的子模块、没被排掉的嵌套仓库，各按它自己的 git 取同一批（repoFiles 一层层往里取），路径写成从项目根算起的；同一个仓库的另一份检出
// （项目里 git worktree add 出来的目录）不算——它是同一套测试的第二份，算进来文件数翻倍，还把临时分支的测试写进入库的页面。
// 之后照遍历的口径再筛：跳过的两张表按从项目根算起的路径判（任意深度的 SKIP_ANY、只在项目根的 SKIP_ROOT），只留磁盘上在的普通文件（已跟踪而删掉了的、
// 符号链接，遍历也不收）；所在目录读不了的（lstat 抛 EACCES / EPERM）照收，到 extract 里按读不出用例算。git 不在（ENOENT）或者 root 不在工作树里，
// 照遍历（design-rules 的 listFiles，design-trace 用的那一份）；别的失败（safe.directory 不对、索引坏了这一类，子模块与嵌套仓里的同样）抛 GitFailed，
// 不悄悄退回遍历——退回了，页面就随机器变。
export class GitFailed extends Error {}
const GIT = { shell: false, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, LC_ALL: 'C' } };
// 在 git 钩子里调用时，环境里带着 GIT_DIR、GIT_INDEX_FILE 这类：项目根那一次照旧继承（提交钩子里它读的正是要提交的那份索引）；对子模块与嵌套仓
// 跑的每一次 git 先去掉这一批指向仓库位置的变量（git 的 githooks 文档对钩子里操作别的仓库就是这么要求的），不然读的是伞仓的索引。
// 不照 rev-parse --local-env-vars 整张清：GIT_CONFIG_COUNT / KEY / VALUE 与 GIT_CONFIG_PARAMETERS 留着，环境变量给的 safe.directory 靠它们，
// git 自己进子模块时也留着这两样。
const REPO_VARS = new Set(['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_PREFIX', 'GIT_IMPLICIT_WORK_TREE']);
const SUB = { ...GIT, env: Object.fromEntries(Object.entries(GIT.env).filter(([k]) => !REPO_VARS.has(k))) };
const git = (dir, sub, ...args) => spawnSync('git', ['-C', dir, ...args], sub ? SUB : GIT);
const isTest = (f) => CODE_EXT.has(extname(f)) && isTestFile(f);
const own = (f) => { const p = f.split('/'); return !p.slice(0, -1).some((s) => SKIP_ANY.has(s)) && !(p.length > 1 && SKIP_ROOT.has(p[0])); };
// 报错带上 git 报错的全文（修法提示常在第一行之后，只留第一行就丢了），由入口打一行起头、不打调用栈；子模块、嵌套仓里出的错点名是哪个仓库。
function gitFailed(r, repo) {
  const why = r.error ? r.error.message : r.status === null ? `git 被信号 ${r.signal} 终止` : `git 退出码 ${r.status}`, said = String(r.stderr ?? '').trim();
  return new GitFailed(`测试设计：取 git 认的文件失败（${why}）${repo ? `，出错的是项目里的 ${repo} 这个仓库` : ''}${said ? `\n${said}` : ''}`);
}
// lstat：不在交回 undefined，所在目录读不了交回 'noAccess'，别的错照常抛。
const statOf = (p) => { try { return lstatSync(p, { throwIfNoEntry: false }); } catch (e) { if (noAccess(e)) return 'noAccess'; throw e; } };
// 一个仓库的存放处（rev-parse --git-common-dir）是哪一个：同一个仓库的几份检出（git worktree add 出来的）共用一个，子模块的在父仓 .git/modules/<名> 下、
// 与父仓的不同。交回的相对路径是相对 -C 那个目录的，照它解析成绝对路径（不用 --path-format=absolute，那要 git 2.31 以上）；比设备号与 inode、
// 不比路径的字，符号链接、大小写、相对与绝对的写法都不碍事。
const storeId = (dir, store) => { const s = statSync(resolve(dir, store.trim()), { bigint: true }); return `${s.dev}:${s.ino}`; };
// 一个仓库里 git 认的测试文件，路径从项目根算起，收进 out（repo 是这个仓库在项目里的位置，项目根是 ''；taken 是已经取过的仓库的存放处，项目根的打头）。
// 父仓的清单里，登记的子模块是一条目录项（backend），没跟踪的嵌套仓是带结尾斜杠的一条（nested/）：里面有 .git、存放处还没取过的照这个办法往里取；
// 存放处取过了的是同一个仓库的另一份检出，不取（项目根自己是一份 linked worktree 时，它底下同一个仓库的别的检出同样不取）；没有 .git 的
// （子模块没取出来，只剩一个空目录）没有文件可算；整个落在跳过的目录里的（own(`${f}/-`) 不成立）不往里取，取出来也全被筛掉。
function repoFiles(root, repo, out, taken) {
  const ls = git(join(root, repo), repo !== '', 'ls-files', '-co', '--exclude-standard', '-z');
  if (ls.error || ls.status !== 0) throw gitFailed(ls, repo);
  for (const e of new Set(ls.stdout.split('\0'))) {
    if (!e) continue;
    const f = repo ? `${repo}/${e.replace(/\/$/, '')}` : e.replace(/\/$/, ''), st = statOf(join(root, f));
    if (st === 'noAccess' || st?.isFile()) { if (isTest(f)) out.push(f); continue; }
    if (!st?.isDirectory() || !own(`${f}/-`) || !statOf(join(root, f, '.git'))) continue;
    const cd = git(join(root, f), true, 'rev-parse', '--git-common-dir');
    if (cd.error || cd.status !== 0) throw gitFailed(cd, f);
    const id = storeId(join(root, f), cd.stdout);
    if (!taken.has(id)) { taken.add(id); repoFiles(root, f, out, taken); }
  }
  return out;
}
function testFiles(root) {
  const at = git(root, false, 'rev-parse', '--is-inside-work-tree', '--git-common-dir'), [inside, store] = String(at.stdout ?? '').split('\n');
  if (at.error?.code === 'ENOENT' || (at.status === 0 && inside.trim() === 'false') || (at.status !== 0 && /not a git repository/.test(at.stderr ?? ''))) {
    return listFiles(root).filter(isTest);
  }
  if (at.error || at.status !== 0) throw gitFailed(at, '');
  return [...new Set(repoFiles(root, '', [], new Set([storeId(root, store)])))].filter(own);
}

// map：notes.loadMap 校验过的 testLayers（{layers, problems}）；spec：需求规格的事实（没配是 null）；designDocs：算法设计那一份已取好的事实。
// 交回 {files, layers, unlayered, problems, byReq, byDesign}（B 节的形状），或 null。
export function extract(root, { map, spec, designDocs }) {
  const files = testFiles(root).sort(cmp);
  if (!files.length) return null;
  const reqIds = reqIdsOf(spec), re = reqMatcher(reqIds), rulesOf = new Map();
  for (const t of scanTags(root, files).tags) {
    const f = t.where.slice(0, t.where.lastIndexOf(':')); // 出处是「路径:行号」，路径里可以有冒号
    (rulesOf.get(f) ?? rulesOf.set(f, new Set()).get(f)).add(t.id);
  }
  const a = assignTests(map, files), layerOf = new Map(a.layers.flatMap((l) => l.files.map((f) => [f, l.id])));
  const list = files.map((f) => {
    const kind = KIND[extname(f)] ?? 'other', layer = layerOf.get(f) ?? null;
    let src;
    try { src = readFileSync(join(root, f), 'utf8'); } catch (e) { if (!noAccess(e)) throw e; return { file: f, layer, kind, cases: null, rules: [], reqs: [] }; }
    return { file: f, layer, kind, cases: casesOf(f, kind, src), rules: [...(rulesOf.get(f) ?? [])].sort(cmp), reqs: re ? [...new Set(src.match(re) ?? [])].sort(cmp) : [] };
  });
  const by = new Map(list.map((x) => [x.file, x]));
  const layers = a.layers.map((l) => {
    const xs = l.files.map((f) => by.get(f));
    return { id: l.id, title: l.title, run: l.run, status: l.status, files: xs.length, cases: xs.reduce((s, x) => s + (x.cases?.length ?? 0), 0), unread: xs.filter((x) => x.cases === null).length };
  });
  const byReq = reqIds.map((id) => ({ id, files: list.filter((x) => x.reqs.includes(id)).map((x) => x.file) }));
  // 规则由哪些测试守着：取自算法设计那一份的事实、不另扫，数与算法设计的页面上报的相同（「没有测试」= 一个标签都没有）。
  const byDesign = designDocs.map((d) => {
    const tested = d.rules.filter((r) => r.tests.length).length;
    return { file: d.file, name: d.name, rules: d.rules.length, tested, untested: d.rules.length - tested };
  });
  return { files: list, layers, unlayered: a.unlayered, problems: a.problems, byReq, byDesign };
}
