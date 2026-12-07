// tests-scan.mjs —— 测试设计的取事实：项目里的测试文件、每个文件读得出的用例、标的规则、提到的需求编号，再归成层
// （第五期测试契约 docs/readable-spec/phase5-test-contract.md A、B 两节；需求 REQ-DOC-008；名字是架构稿 §12 早就留好的）。
// 为什么有它：接手团队里有 3 个测试，要知道这套测试分几层、各怎么跑、每条需求与每条算法规则由哪些测试守着、哪些没有。
// 下游实数（2026-12-07）：后端测试文件 279 个、前端 211 个，提到规则编号的 84 个。
// 测试文件怎么认、走文件跳过哪些目录、规则标签怎么扫，都用 .claude/scripts/lib/design-rules.mjs（与 design-trace、算法设计那一份同一份实现），
// 不在它那张代码扩展名表里的不算；项目在 git 仓库里时只认 git 认的那批文件（testFiles），不在才照它遍历；配置的 ignore 不管这一份——默认的 ignore 本来就把测试目录排掉了。用例只在 code-lex.mjs 切出的
// 「代码」上找（字符串与注释已抹成空格），不另写第三个词法。分层是项目判断，由 notes 读好、校验过交进来，这里不 import notes
// （架构稿 §3：事实不掺 AI 的话）。一个测试文件都没有时交回 null：这个项目没有测试设计这一份。输出排好序，两次逐字节相同。
import { spawnSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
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

// 只算项目自己的文件（A 节）：root 在 git 工作树里时取 git 认的那批——已跟踪的，加上没跟踪、也没被 .gitignore 排掉的（ls-files -co
// --exclude-standard；-z 切分，不走 shell）。虚拟环境、.tox、构建产物这类被排掉的目录里的测试不算，入库的页面不随本机多出来的目录变。
// 之后照遍历的口径再筛：跳过的两张表（任意深度的 SKIP_ANY、只在项目根的 SKIP_ROOT），只留磁盘上在的普通文件（已跟踪而删掉了的、符号链接，
// 遍历也不收）。git 不在（ENOENT）或者 root 不在工作树里，照遍历（design-rules 的 listFiles，design-trace 用的那一份）；别的失败
// （safe.directory 这一类）直接报错，不悄悄退回遍历——退回了，页面就随机器变。
const GIT = { shell: false, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, LC_ALL: 'C' } };
const isTest = (f) => CODE_EXT.has(extname(f)) && isTestFile(f);
const own = (f) => { const p = f.split('/'); return !p.slice(0, -1).some((s) => SKIP_ANY.has(s)) && !(p.length > 1 && SKIP_ROOT.has(p[0])); };
function testFiles(root) {
  const git = (...args) => spawnSync('git', ['-C', root, ...args], GIT);
  const at = git('rev-parse', '--is-inside-work-tree');
  if (at.error?.code === 'ENOENT' || (at.status === 0 && at.stdout.trim() === 'false') || (at.status !== 0 && /not a git repository/.test(at.stderr ?? ''))) {
    return listFiles(root).filter(isTest);
  }
  const ls = at.status === 0 ? git('ls-files', '-co', '--exclude-standard', '-z') : at;
  if (ls.error || ls.status !== 0) {
    throw new Error(`测试设计：取 git 认的文件失败（${ls.error ? ls.error.message : `git 退出码 ${ls.status}：${String(ls.stderr).trim().split('\n')[0]}`}）`);
  }
  return [...new Set(ls.stdout.split('\0'))].filter((f) => f && isTest(f) && own(f) && lstatSync(join(root, f), { throwIfNoEntry: false })?.isFile());
}

// 文件本身读不了的（没有读权限，B 节）：cases 为 null、rules 与 reqs 为空数组，记进「读不出用例的文件」、页面上看得见，不让整次生成失败。
// 只兜读权限这一种，别的读错照常抛。
const noAccess = (e) => e?.code === 'EACCES' || e?.code === 'EPERM';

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
