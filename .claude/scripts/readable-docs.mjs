#!/usr/bin/env node
// readable-docs.mjs —— 「人读文档」生成器的入口：串起 取事实 → 连关联绑说明 → 出页面 → 核对（架构稿 §2 cli）。
// 为什么有它：conflation 约两周后交接，接手的 10 人没有 AI 编程工具，第一步就看数据库设计，而那约一百张表没有任何说明
// （需求 REQ-DOC-001；契约 docs/readable-spec/phase1-db-contract.md；2026-11-22 Task 1.1 先做 init 与 build --facts-json）。
// 用法：node .claude/scripts/readable-docs.mjs <子命令> [--root <目录>] [--json]
//   init                 起草 docs/readable-src/config.json；已存在则一个字节不动、报「配置已存在」
//   init --suggest       只读：照现在的项目重做一遍起草、与配置比，报漏列的建表定义、代码目录、需求规格、架构文档与上手文档（契约 I 节第 5 条；上手文档只在配置里有 guides 这一项时报）；
//                        退出码 0 没有漏项、1 有漏项，配置不在退出码 2
//   build --facts-json   只取事实、不出页面：文档模型（一份 JSON）打到标准输出，提示走标准错误
//   build                出页面到 docs/readable/（2026-11-23 Task 1.2 先出数据库设计，Task 2.2 加需求规格）：先写同级临时目录，写完核对再整目录换上
//   pending [--json]     按表列出要补的说明（2026-11-23 Task 1.4）；--json 时每张表附一份上下文，退出码恒为 0
//   note put [--file <文件>]                  交若干段「## <锚点>」加正文（不给文件读标准输入），全过才落盘、盖指纹、记 draft
//   note confirm <锚点…> | --all  --by <名字>  指纹对得上的记成 reviewed；对不上的不改、列出来，退出码 1
//   note drop <锚点…>                         删掉这几段说明
//   check [--json]       逐项比对文档与来源（2026-11-23 Task 1.5，契约 H 节），一条一行「在哪：怎么不一致」，末行「不一致 N 条」；摘要走标准错误
//   structure [--page <架构首页文件>] [--json]  只读：从一张架构首页读回结构的五样（2026-11-24，契约 I 节第 14 条），不给 --page 读 docs/readable/arch/index.html；
//                        页面不在、是没有读回标记的旧格式、项目没出架构设计都是退出码 2
//   --root   目标目录，默认 $CLAUDE_PROJECT_DIR，再默认当前目录
//   --json   init（含 --suggest）、pending、check 与 structure 的结果只出一份 JSON（标准输出只有它）
// 退出码：0 成功；1 有不一致（check 的清单不空、note confirm 遇到指纹对不上的）；2 用法或配置错（含 note put 整批被拒、structure 取不到结构）；3 脚本自身出错（含页面落盘失败、build 落盘前的自检不过）
// 测试注入点：READABLE_FAIL_AT=render 时，build 在写完一半页面时模拟失败（契约 C 节「原子落盘」）；
// READABLE_FAIL_AT=selfcheck 时，build 落盘前的自检拿到的事实多一个列，模拟出页面的代码少出了一个列（在 check.mjs）；
// READABLE_FAIL_AT=leak 时，第一张表的表页上多出一个没隐去的内网地址，模拟某个字段忘了过隐去，落盘前的兜底拦下（在 render/db-scrub.mjs）。
// READABLE_FAIL_AT=spec-cut 时，需求规格切出来的第一块带字的少一个字，还原自检拦下：build、check、build --facts-json 都退出码 3、
// 什么都不出（在 sources/md-blocks.mjs，第二期契约 B 节）；READABLE_FAIL_AT=spec-render 时，出页面的代码把第一条带字的列表项的
// 最后一个字丢掉，落盘前的自检拦下、原有页面不动（在 render/spec.mjs，第二期契约 D 节）。
// READABLE_FAIL_AT=arch-render 时，出页面的代码在第一个有文件的模块页上漏掉一个文件那一行，落盘前的自检拦下、原有页面不动（在 render/arch-module.mjs，第三期契约 D、E 节）；
// arch-show-key 第一个文件显示的路径写错、arch-show-head 第一条文件头说明少最后一个字（同在 render/arch-module.mjs），
// arch-drop-section 架构首页「没有被项目里别的文件引用的」整段不出（在 render/arch.mjs）。这四个在没有架构这一份的项目上报错、退出码 3（在 readable/pipeline.mjs 的 pages）。
// 现有的架构文档（archDocs，第三期 Task 3.5）另有两个，都落在第一份上：READABLE_FAIL_AT=arch-doc-cut 切出来的第一块带字的少一个字，
// 还原自检拦下（在 sources/md-blocks.mjs，没配 archDocs 时报错）；arch-doc-render 出页面的代码把第一条带字的列表项的最后一个字丢掉，
// 落盘前的自检拦下（在 render/spec.mjs，经 render/arch-docs.mjs 交进去；没有这些页面时在 readable/pipeline.mjs 的 pages 报错）。都是退出码 3。
// 测试设计（第五期 Task 5.3）另有两个，都在 render/test.mjs、由落盘前的自检（readable/check-test.mjs）拦下、原有页面不动：READABLE_FAIL_AT=test-layer-drop
// 测试设计首页的分层一览少出第一层那一行；test-req-flip 需求表里第一条有测试的需求写成「没有测试提到它」。没有测试设计这一份时设了直接报错。都是退出码 3。
// 业务入门（第五期 Task 5.4）另有一个：READABLE_FAIL_AT=biz-doc-cut 口径库（domain/）第一份切出来的第一块带字的少一个字，还原自检拦下、原有页面不动
// （在 readable/sources/biz-guide.mjs 交给 sources/md-blocks.mjs）；没有口径库时设了直接报错。也是退出码 3。
// 配置与项目判断的读取与校验在 notes.mjs（架构稿把 docs/readable-src/ 的读写归 notes，2026-11-23 Task 1.3 从这里搬过去）；
// init 起草配置与走文件的 walk 在 readable/init.mjs（第三期 Task 3.4 搬过去，给架构这一份腾地方）。
// 取事实（codeFiles、collect、loadFacts）、出页面（pages）与 build 末尾报事实的几行在 readable/pipeline.mjs
// （2026-12-07 第五期 Task 5.3 第 0 步连同注释原样搬过去，这里只留解析参数、各子命令与退出码）。
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { cmp } from './readable/model.mjs';
import { cmdInit, cmdSuggest } from './readable/init.mjs';
import { SpecLoss } from './readable/sources/md-blocks.mjs';
import { GitFailed } from './readable/sources/git-files.mjs';
import { ConfigError, loadConfig, putNotes, confirmNotes, dropNotes, pendingList } from './readable/notes.mjs';
import { collect, loadFacts, pages, tallies } from './readable/pipeline.mjs';
import { OUT, publish } from './readable/render/publish.mjs'; // 原子落盘归 render 模块（契约 C 节），入口只调用它
import { CheckFailed, runCheck, selfCheck, lines, summaryLine } from './readable/check.mjs';
import { StructureUnreadable, readStructure, structureLine } from './readable/structure.mjs';
const USAGE = 'readable-docs.mjs <init [--suggest] | build [--facts-json] | check | pending | structure [--page <架构首页文件>] | note put [--file <文件>] | note confirm <锚点…>|--all --by <名字> | note drop <锚点…>> [--root <目录>] [--json]';
const NOTE_ACTIONS = ['put', 'confirm', 'drop'];
const CHECK_PAGE_CAP = 10; // 契约 H 节：check 的人读输出里不是现行的页超过 10 张只列前 10 张

function die(code, msg) { console.error(`readable-docs: ${msg}`); process.exit(code); }
const usage = (msg) => die(2, `${msg}（用法：${USAGE}）`);

function parseArgs(argv) {
  const sub = argv[0];
  if (!sub || sub.startsWith('-')) usage('缺子命令');
  if (!Object.hasOwn(COMMANDS, sub)) usage(`未知子命令：${sub}`);
  const o = { sub, root: process.env.CLAUDE_PROJECT_DIR || process.cwd(), json: false, factsJson: false, suggest: false, action: null, file: null, by: null, all: false, anchors: [], page: null };
  const value = (i, flag) => { if (argv[i] === undefined) usage(`${flag} 缺值`); return argv[i]; };
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--root') o.root = value(++i, '--root');
    else if (a === '--json') o.json = true;
    else if (a === '--facts-json' && sub === 'build') o.factsJson = true;
    else if (a === '--suggest' && sub === 'init') o.suggest = true;
    else if (a === '--page' && sub === 'structure') o.page = value(++i, '--page');
    else if (sub === 'note' && !o.action && NOTE_ACTIONS.includes(a)) o.action = a;
    else if (o.action === 'put' && a === '--file') o.file = value(++i, '--file');
    else if (o.action === 'confirm' && a === '--by') o.by = value(++i, '--by').trim();
    else if (o.action === 'confirm' && a === '--all') o.all = true;
    else if ((o.action === 'confirm' || o.action === 'drop') && !a.startsWith('-')) o.anchors.push(a);
    else usage(`未知参数：${a}`);
  }
  if (sub === 'note' && !o.action) usage('note 后面要跟 put、confirm 或 drop');
  if (o.action === 'confirm') {
    if (!o.by) usage('note confirm 要用 --by <名字> 写明谁抽审的');
    if (/[<>\r\n]/.test(o.by)) usage('--by 的名字里不许有尖括号与换行');
    if (o.all === (o.anchors.length > 0)) usage('note confirm 要么点名锚点，要么 --all，二者取一');
  }
  if (o.action === 'drop' && !o.anchors.length) usage('note drop 后面要跟要删的锚点');
  if (o.file !== null && !(existsSync(o.file) && statSync(o.file).isFile())) usage(`--file 不是文件：${o.file}`);
  if (!existsSync(o.root) || !statSync(o.root).isDirectory()) usage(`--root 不是目录：${o.root}`);
  return o;
}

// 核对（契约 H 节）：四项都在 check.mjs；这里只取事实、重出一遍交过去、出结果、定退出码。
function cmdCheck(o) {
  const cfg = loadConfig(o.root), facts = collect(o.root, cfg, {});
  const r = runCheck({ dir: join(o.root, OUT), label: `${OUT}/`, facts, rendered: pages(o.root, cfg, facts).files });
  if (o.json) process.stdout.write(`${JSON.stringify(r, null, 2)}\n`);
  // 人读输出里不是现行的页最多列 10 张，其余报个数（契约 H 节「输出」）；--json 照旧全列。
  else { console.error(`readable-docs: ${summaryLine(r.summary)}`); console.log(lines(r.problems, CHECK_PAGE_CAP).join('\n')); }
  process.exitCode = r.ok ? 0 : 1;
}

function cmdBuild(o) {
  const cfg = loadConfig(o.root), skipped = {};
  const facts = collect(o.root, cfg, skipped);
  const { tally, archTally, testTally, bizTally, guideTally, linksTally } = tallies(cfg, facts);
  const sk = Object.entries(skipped).sort((a, b) => cmp(a[0], b[0]));
  if (o.factsJson) {
    // 不用 process.exit：大块输出写进管道时提前退出会截断，只设退出码让事件循环自己排空。
    process.stdout.write(`${JSON.stringify(facts, null, 2)}\n`);
    console.error(`readable-docs: ${tally}`);
    if (archTally) console.error(`readable-docs: ${archTally}`);
    if (testTally) console.error(`readable-docs: ${testTally}`);
    for (const x of [bizTally, guideTally, linksTally]) if (x) console.error(`readable-docs: ${x}`); // 业务入门、上手指南、需求关联（第五期两份契约 B 节），各自为 null 时不出
    if (sk.length) console.error(`readable-docs: 略过的非结构语句：${sk.map(([k, n]) => `${k} ${n}`).join('、')}`);
    return;
  }
  const { db, spec, arch, archDocs, design, test, biz, guide, links, files } = pages(o.root, cfg, facts);
  // 落盘前对临时目录跑核对第 2 项（契约 H 节），不过就不换上，CheckFailed 往上抛成退出码 3。
  publish(o.root, files, (tmp) => selfCheck(tmp, facts));
  const bytes = files.reduce((s, f) => s + Buffer.byteLength(f.html), 0);
  console.log(`已生成 ${OUT}/：${files.length} 个页面、${bytes} 字节`);
  console.log(`  数据库设计：${tally}；组页 ${db.stats.groupPages} 页，最大一页 ${db.stats.largest} 张表`);
  if (archTally) console.log(`  ${archTally}`);
  if (arch) console.log(`  架构设计：${arch.stats.pages} 页（首页、接口总表，模块页 ${arch.stats.modules} 页）；隐去 ${arch.stats.hidden} 处`);
  // 现有的架构文档（第三期契约 D 节末段）：配了才多这一行，没配的报数与之前逐字相同；没有架构这一份的写明没出。
  const sum = (key) => archDocs.reduce((s, d) => s + d.stats[key], 0);
  if (facts.archDocs.length) console.log(`  现有架构文档：${arch ? `${archDocs.length} 份、共 ${sum('pages')} 章、${sum('blocks')} 块；隐去 ${sum('hidden')} 处` : '配了 archDocs，但这个项目没有架构这一份，没出'}`);
  // 算法设计（第五期契约 D 节）：有设计详述才多这一行，没有的报数与之前逐字相同。
  const g = design?.stats;
  if (g) console.log(`  算法设计：设计详述 ${g.docs} 份、现行规则 ${g.rules} 条（没有测试的 ${g.untested} 条）、已取代 ${g.superseded} 条；共 ${g.chapters} 章、${g.blocks} 块，规则表 ${g.docs} 页；原文隐去 ${g.hidden} 处，首页与规则表隐去 ${g.listHidden} 处`);
  // 测试设计（第五期测试契约 B、D 节）：有测试文件才多这两行，排在算法设计后面——报事实的那一行同 --facts-json，页面的几页、隐去几处另起一行。
  if (testTally) console.log(`  ${testTally}`);
  if (test) console.log(`  测试设计的页面：${test.stats.pages} 页（首页、层页 ${test.stats.layers} 页）；隐去 ${test.stats.hidden} 处`);
  // 业务入门、上手指南（第五期契约 B、D 节）：报事实的一行同 --facts-json，接在测试设计后面，页面的几页、隐去几处各另起一行；
  // 各自为 null 时都不出，没有的项目报数与之前逐字相同。
  for (const [t, p, name, what] of [[bizTally, biz, '业务入门', '口径库'], [guideTally, guide, '上手指南', '上手文档']]) {
    if (t) console.log(`  ${t}`);
    if (p) console.log(`  ${name}的页面：${p.stats.pages} 页（首页与${what}逐块页 ${p.stats.docs} 份）；隐去 ${p.stats.hidden} 处`);
  }
  // 需求关联（第五期需求关联契约 B 节）：报事实的一行同 --facts-json，接在上手指南后面；links 为 null 时不出，没有这一份的项目报数与之前逐字相同。
  if (linksTally) console.log(`  ${linksTally}`);
  if (links) console.log(`  需求关联的页面：${links.stats.pages} 页；隐去 ${links.stats.hidden} 处`); // 页面的几页、隐去几处另起一行（D 节），同业务入门那两行
  if (spec) {
    const k = {};
    for (const b of facts.spec.blocks) k[b.kind] = (k[b.kind] || 0) + 1;
    const kinds = Object.entries(k).sort((a, b) => cmp(a[0], b[0])).map(([x, n]) => `${x} ${n}`).join('、');
    console.log(`  需求规格：取自 ${cfg.spec}，${spec.stats.pages} 章、${spec.stats.blocks} 块（${kinds || '没有块'}）；隐去 ${spec.stats.hidden} 处`);
  }
  if (sk.length) console.log(`  略过的非结构语句：${sk.map(([k, n]) => `${k} ${n}`).join('、')}`);
}

const refuse = (msg) => { console.error(`readable-docs: ${msg}`); process.exitCode = 2; };
const indent = (text) => text.split('\n').map((l) => `    ${l}`).join('\n');
const today = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };

// 说明的落盘只经这几个命令（契约 G 节）；校验、指纹、落盘都在 notes，这里只读输入、报结果、定退出码。
function cmdNote(o) {
  if (o.action === 'drop') {
    const r = dropNotes(o.root, o.anchors);
    if (r.missing.length) return refuse(`这几个锚点没有说明，一段都没删：${r.missing.join('、')}`);
    console.log(`已删掉 ${r.dropped.length} 段说明：${r.dropped.join('、')}`);
    return;
  }
  const facts = loadFacts(o);
  if (o.action === 'put') {
    const r = putNotes(o.root, facts, readFileSync(o.file ?? 0, 'utf8'));
    if (!r.ok) {
      for (const p of r.problems) console.error(`readable-docs: ${p.where}：${p.reasons.join('；')}`);
      return refuse(`有 ${r.problems.length} 处不过，整批没有落盘`);
    }
    console.log(`已落盘 ${r.written.length} 段说明，状态 draft：${r.written.join('、')}`);
    return;
  }
  const r = confirmNotes(o.root, facts, o.all ? null : o.anchors, o.by, today());
  if (r.missing.length) return refuse(`这几个锚点没有说明，一段都没改：${r.missing.join('、')}`);
  console.log(`已记成 reviewed（${o.by}，${today()}）${r.confirmed.length} 段${r.confirmed.length ? `：${r.confirmed.join('、')}` : ''}`);
  if (r.kept.length) console.log(`原本已抽审、--all 没动的 ${r.kept.length} 段：${r.kept.join('、')}`);
  for (const m of r.mismatched) console.log(`没改 ${m.anchor}：${m.why}`);
  if (r.mismatched.length) process.exitCode = 1;
}

function cmdPending(o) {
  const r = pendingList(o.root, loadFacts(o));
  if (o.json) { process.stdout.write(`${JSON.stringify(r, null, 2)}\n`); return; }
  const s = r.summary;
  console.log(`要补的：表 ${s.tables} 张（缺表说明 ${s.missingTables} 张）、缺含义的列 ${s.columns} 个、组 ${s.groups} 个、doc:db ${s.doc ? '要补' : '不用补'}；待更新 ${s.stale} 段、孤儿 ${s.orphans} 段`);
  const staleLines = (list) => list.forEach((x) => console.log(`  待更新 ${x.anchor}，旧正文：\n${indent(x.text)}`));
  for (const t of r.tables) {
    const what = [t.missingTable ? '缺表说明' : null, t.missingColumns.length ? `缺含义的列 ${t.missingColumns.length} 个：${t.missingColumns.join('、')}` : null].filter(Boolean);
    console.log(`${t.anchor}${what.length ? `  ${what.join('；')}` : ''}`);
    staleLines(t.stale);
  }
  // 架构的（第三期契约 C 节）接在数据库设计的各项后面、孤儿前面；没有模块的项目一行都不多。
  // 测试设计的导读 doc:test（第五期测试契约 C 节）再接在架构的后面；没有测试文件的项目一行都不多。业务入门与上手指南的导读
  // doc:biz、doc:guide（第五期契约 C 节）再接在 doc:test 后面，同样没有那一份的一行都不多。
  if (s.modules || s.archDoc) console.log(`架构要补的：模块 ${s.modules} 个（缺说明 ${s.missingModules} 个）、doc:arch ${s.archDoc ? '要补' : '不用补'}`);
  for (const g of [...r.groups, ...(r.doc ? [r.doc] : []), ...r.modules, ...(r.archDoc ? [r.archDoc] : []), ...(r.testDoc ? [r.testDoc] : []), ...(r.bizDoc ? [r.bizDoc] : []), ...(r.guideDoc ? [r.guideDoc] : [])]) {
    console.log(`${g.anchor}${g.missing ? '  缺说明' : ''}`);
    if (g.stale) staleLines([g.stale]);
  }
  // 需求关联要看的（第五期需求关联契约 C 节）：接在各段导读后面、孤儿前面；没有这一份、或一条要看的都没有（r.links 为 null）时一行都不多。
  if (r.links) {
    const n = (st) => r.links.items.filter((x) => x.state === st).length;
    console.log(`需求关联要看的：未关联 ${n('unlinked')} 条、待复核 ${n('review')} 条`);
    for (const x of r.links.items) console.log(`${x.req}  ${x.state === 'unlinked' ? '未关联' : '待复核'}`);
  }
  for (const x of r.orphans) console.log(`孤儿 ${x.anchor}（锚点已经不存在），正文：\n${indent(x.text)}`);
}

// 取结构（契约 I 节第 14 条）：只读，读法在 readable/structure.mjs。不给 --page 读本项目的架构首页，先看配置——没配 codeRoots 的项目不出架构设计；
// 给了 --page（提交前那一段把上一个提交里的首页写到临时文件交进来）只读那一页、不看配置，相对路径照当前目录算（同 note put --file）。
function cmdStructure(o) {
  if (o.page === null && !loadConfig(o.root).codeRoots.length) return refuse('这个项目没出架构设计（配置里 codeRoots 是空的），没有结构可取');
  const file = o.page ?? join(o.root, OUT, 'arch', 'index.html'), label = o.page ?? `${OUT}/arch/index.html`;
  if (!existsSync(file) || !statSync(file).isFile()) return refuse(`架构首页不在：${label}${o.page === null ? '（还没出过架构设计，先跑 build）' : ''}`);
  let s;
  try { s = readStructure(readFileSync(file, 'utf8')); } catch (e) { if (e instanceof StructureUnreadable) return refuse(`${label}：${e.message}`); throw e; }
  if (o.json) process.stdout.write(`${JSON.stringify(s, null, 2)}\n`);
  else console.log(structureLine(s));
}

// 子命令表：后续 Task 在这里换掉桩（build 的页面分支在 cmdBuild 里）。
const COMMANDS = {
  init: (o) => (o.suggest ? cmdSuggest(o) : cmdInit(o)),
  build: cmdBuild,
  check: cmdCheck,
  pending: cmdPending,
  structure: cmdStructure,
  note: cmdNote,
};

try {
  const o = parseArgs(process.argv.slice(2));
  COMMANDS[o.sub](o);
} catch (e) {
  // 配置错与 map.json 不是合法 JSON 由 notes 抛 ConfigError：是用法错，退出码 2；别的都是本脚本的错。
  if (e instanceof ConfigError) { console.error(`readable-docs: ${e.message}`); process.exitCode = 2; }
  // build 落盘前的自检不过：新页面没换上，说明哪一页哪一项对不上，退出码 3（契约 H 节）。
  else if (e instanceof CheckFailed) { console.error(`readable-docs: ${e.message}`); process.exitCode = 3; }
  // 需求规格切块的还原自检不过（第二期契约 B 节）：点名哪一行对不上，退出码 3，什么都不出。
  else if (e instanceof SpecLoss) { console.error(`readable-docs: ${e.message}`); process.exitCode = 3; }
  // 测试设计取 git 认的文件、上手指南取根目录下 git 认的构建文件名失败（第五期两份契约，判法在 readable/sources/git-files.mjs）：
  // 报错点名是哪一份、带上 git 报错的全文（修法提示在里面），不打调用栈，退出码 3。
  else if (e instanceof GitFailed) { console.error(`readable-docs: ${e.message}`); process.exitCode = 3; }
  else { console.error(`readable-docs: 脚本自身出错：${e?.stack || e}`); process.exitCode = 3; }
}
