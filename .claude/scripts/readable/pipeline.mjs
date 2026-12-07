// pipeline.mjs —— 入口串起各段的那一截（架构稿 §2 cli、§12）：扫哪些代码文件、取事实、出页面，加 build 末尾报事实的那几行。
// 为什么拆出来：入口 readable-docs.mjs 到 2026-12-07 已 289 行，第五期还要接测试设计这一份，再往里加就过三百行。
// 2026-12-07 第五期 Task 5.3 第 0 步把 codeFiles、collect、loadFacts、pages 连同注释原样搬来，入口只留解析参数、各子命令与退出码；
// 搬的时候一个字没改，build、build --facts-json、check、pending --json 的输出与搬之前逐字节相同。页面的报数仍在入口：它要等页面出完才有。
import { basename, resolve } from 'node:path';
import { cmp } from './model.mjs';
import { walk } from './init.mjs';
import { extract as extractDdl } from './sources/sql-ddl.mjs';
import { extract as extractCode, isCodeFile } from './sources/code-scan.mjs';
import { extract as extractSpec, extractDocs } from './sources/md-blocks.mjs';
import { extract as extractImports } from './sources/code-imports.mjs';
import { extract as extractDesign } from './sources/design-docs.mjs';
import { extract as extractTests } from './sources/tests-scan.mjs';
import { buildFiles, extractBiz, extractGuide } from './sources/biz-guide.mjs';
import { globRe } from './arch-map.mjs';
import { addRoutes } from './sources/code-routes.mjs';
import { loadConfig, loadMap, bindNotes, STATUSES } from './notes.mjs';
import { readRuns } from './guide-runs.mjs';
import { guideVersion } from './notes-biz-guide.mjs';
import { link } from './links.mjs';
import { buildArch } from './links-arch.mjs';
import { buildLinks, moduleReqs } from './links-req.mjs';
import { reqIdOf } from './model-spec.mjs';
import { renderDb } from './render/db.mjs';
import { renderArch } from './render/arch.mjs';
import { renderHome } from './render/layout.mjs';
import { renderSpec } from './render/spec.mjs';
import { renderArchDocs } from './render/arch-docs.mjs';
import { renderDesign } from './render/design.mjs';
import { renderTest } from './render/test.mjs';
import { linksView, renderLinks } from './render/req-links.mjs';
import { renderBiz } from './render/biz.mjs';
import { renderGuide } from './render/guide.mjs';

// 扫谁写谁读的文件（契约 F 节）：codeRoots 下的 .py 与 JS 一族，去掉 ignore 命中的；几个 codeRoots 重叠的只扫一次。
export const codeFiles = (root, cfg) => [...new Set(cfg.codeRoots.flatMap((d) => walk(root, cfg.ignore, d)).filter(isCodeFile))].sort(cmp);

// 取事实（契约 B、F 节）：建表定义（含 ddl 里列的代码文件）→ 项目判断（notes 读与校验）→ 代码里的写读 → 连起来
// → 绑说明（契约 G 节：notes 按现行的切片判现行、待更新、孤儿，交给页面与 --facts-json 的是同一份）。
// 需求规格的切块（第二期契约 B 节）最先做：还原自检不过就抛 SpecLoss，后面的都不必跑，也不会打出半份结果；没配 spec 的是 null。
// 现有的架构文档（archDocs，第三期契约 D 节末段）紧跟着同样切、同样自检；没配的是空数组。没有架构这一份的项目照样切（事实里有），只是不出页面。
// 设计详述（docs/design/*.md，第五期契约 A、B 节）再跟着同样切、同样自检：位置是框架定的、不进配置，ignore 命中的不算（目录被忽略的整份不算，
// 同 walk 的口径）。项目没有设计详述时事实里只多两个空数组；有的话每个模块另记它的文件落进了哪几份的代码范围（可空）。
export function collect(root, cfg, skipped) {
  const spec = extractSpec(cfg, root), archDocs = extractDocs(cfg, root);
  const ign = cfg.ignore.map(globRe), design = extractDesign(root, (rel) => ign.some((r) => r.test('docs/') || r.test('docs/design/') || r.test(rel)));
  // 业务入门与上手指南（第五期契约 docs/readable-spec/phase5-biz-guide-contract.md A、B 节，2026-12-07 Task 5.4）再跟着同样切、同样自检：
  // 口径库 domain/ 的位置是框架定的，ignore 的判法同上一行；上手指南要配置里有 guides 这一项才有，人记的「照着跑过没有」（runs.json，归 notes 读）
  // 只在这时读，导读版本要等绑完说明才补得上。两样各自没有时是 null。
  const biz = extractBiz(root, spec, (rel) => ign.some((r) => r.test('domain/') || r.test(rel))), g = extractGuide(cfg, root);
  const guide = g && { docs: g.docs, noteVersion: null, ...readRuns(root), codeRoots: g.codeRoots, buildFiles: null }; // buildFiles 等测试设计取完再补（见下）
  const ddl = extractDdl(cfg, root, skipped);
  const map = loadMap(root, ddl.tables.map((t) => t.name));
  const scan = extractCode(cfg, root, codeFiles(root, cfg), [...ddl.tables, ...ddl.views].map((x) => x.name));
  const linked = link(ddl, scan, map, cfg.ddl);
  const unscanned = scan.unscanned.sort((a, b) => cmp(a.file, b.file));
  // ambiguous（契约 F 节「提到了表名、像 SQL 又不像的」）：取事实那边 2026-11-23 正在加，连起来的结果里有就用它，
  // 只有扫描结果里有就用扫描的，都还没有时是空清单——只兜「这个键还没出」这一种，键在而形状不对照样往下报错。
  const ambiguous = linked.ambiguous ?? scan.ambiguous ?? [];
  // 文件清单、文件头说明与引用边（第三期契约 B 节，2026-11-23 Task 3.1）：交过去的是 codeRoots 下去掉 ignore 的全部文件，
  // 不只代码文件——别的扩展名要按扩展名报数（「没扫的文件」），不装作扫过。接口（Task 3.2）从同一批文件里取，填进 code.routes。
  const codeAll = [...new Set(cfg.codeRoots.flatMap((d) => walk(root, cfg.ignore, d)))].sort(cmp);
  const code = addRoutes(extractImports(cfg, root, codeAll), cfg, root, codeAll);
  // 照模块划分汇总（第三期契约 B 节「汇总成模块」，Task 3.3）：划分取自 map.json 的 modules，没有就按目录分；表的写读取自上面的 usage。
  const arch = buildArch(code, linked.usage, map.arch, cfg.codeRoots);
  if (design.designDocs.length) arch.modules = arch.modules.map((m) => ({ ...m, designDocs: design.covers(m.files) }));
  // 测试设计（第五期测试契约 A、B 节，2026-12-07 Task 5.3）：测试文件取自整个项目、不看配置的 ignore；分层取自 map.json 的 testLayers，
  // 没有就按目录分；需求编号只认上面需求规格里带 req: 锚点的块，规则有没有测试取自上面设计详述的事实、不另扫。一个测试文件都没有时是 null。
  const tests = extractTests(root, { map: map.tests, spec, designDocs: design.designDocs });
  // 上手指南根目录下的构建与依赖文件名（git 仓库里只认 git 认的，2026-12-07 Task 5.5）放在测试设计之后取：两样读的是同一份索引，git 坏了时
  // 先报测试设计那一次，报错与之前相同；占位先写在上面，事实里键的先后不变。
  if (guide) guide.buildFiles = buildFiles(root);
  // 需求关联（第五期契约 docs/readable-spec/phase5-links-contract.md A、B 节，2026-12-07 Task 5.5）：map.json 的 reqLinks 由 notes 原样交出，
  // 对着上面的需求规格块与架构的模块逐条校验；数据存哪取架构模块的读写表、怎么验取测试设计的 byReq，不另扫。没有这一份时是 null，模块上不多 reqs。
  const links = buildLinks(spec, arch, tests, map.reqLinks, STATUSES);
  if (links) arch.modules = arch.modules.map((m) => ({ ...m, reqs: moduleReqs(links, m.id) }));
  const facts = { ...ddl, groups: linked.groups, usage: linked.usage, dynamic: linked.dynamic, ambiguous, codeTables: linked.codeTables, unscanned, mapProblems: map.problems, spec, archDocs, code, arch,
    designDocs: design.designDocs, designOrphanTags: design.designOrphanTags, tests, biz, guide, links };
  const out = { ...facts, ...bindNotes(root, facts) };
  if (guide) guide.noteVersion = guideVersion(out.notes); // 导读的切片不含版本，先绑后补不动指纹
  return out;
}
export const loadFacts = (o) => collect(o.root, loadConfig(o.root), {});

// 出页面（只返回「路径 → 内容」，不碰磁盘）：build 落盘与 check 第 1 项重出用的是这同一个，两边才比得上。
// 配置里没写 title 时用根目录名，同 init 起草的口径；页面上不出现根目录的绝对路径。
// 首页的标题用 renderDb 隐去过的那一份（契约 G 节：配置的标题也过隐去）。
// 配了需求规格的再出 spec/ 下的页面，首页的文档清单多一项（第二期契约 C 节，2026-11-23 Task 2.2）；spec 为 null 的一页都不出、首页不列。
// 有模块的（配了 codeRoots、取得到代码文件）再出 arch/ 下的页面，首页清单里排在数据库设计后面（接手的人先看库、再看架构），
// 表页上「谁在写、谁在读」的文件标出所属的模块：所属关系经 renderDb 的 moduleOf 参数带给表页（第三期契约 D 节）。没有模块的一页不出、表页不变。
// 有架构这一份又配了 archDocs 的，每一份现有的架构文档出在 arch/doc-<两位序号>/ 下，架构首页多第 7 段列它们；没配的一页不多、首页不变。
// 有设计详述的（第五期契约 D 节）再出 design/ 下的页面，首页清单里排在架构设计后面，架构的模块页多一行「设计详述：」（经 renderArch 的 designOf 传下去）；
// 没有的一页不多、模块页与首页不变。
// 有测试文件的（第五期测试契约 D 节，2026-12-07 Task 5.3）再出 test/ 下的页面，首页清单里排在算法设计后面、需求规格前面；
// 需求编号链到需求规格章页上那一块，哪一块在哪一章取自需求规格那一份交回的 perPage（经 specPages 传下去）。没有测试文件的一页不多、首页不变。
// 有业务入门、上手指南的（第五期契约 docs/readable-spec/phase5-biz-guide-contract.md D 节，2026-12-07 Task 5.4）再出 biz/、guide/ 下的页面，
// 首页清单里这两份排最前（REQ-DOC-010「读者先读它」）；规则与例外链回需求规格那一章的地址取需求规格那一份交回的 places。各自为 null 时一页不多、首页不变。
// 有需求关联的（第五期需求关联契约 D 节，2026-12-07 Task 5.5）再出 links/ 下的那一页，首页清单里排在需求规格后面；架构的模块页多一行「实现的需求：」
// （经 renderArch 的 reqsOf 传下去，所以 linksView 在出架构之前调），测试设计需求表的行多带 id（经 renderTest 的 rowIds）。没有这一份的一页不多、各页逐字节不变。
export function pages(root, cfg, facts) {
  const page = { ...cfg, title: typeof cfg.title === 'string' && cfg.title ? cfg.title : basename(resolve(root)) };
  const at = process.env.READABLE_FAIL_AT, hasArch = facts.arch.modules.length > 0; // 架构的注入点（第三期契约 E 节）没有可下手的页时不许悄悄什么都不做
  if (!hasArch && ['arch-render', 'arch-show-key', 'arch-show-head', 'arch-drop-section'].includes(at)) throw new Error(`READABLE_FAIL_AT=${at}：这个项目没有架构这一份，注入点没有可下手的地方`);
  if (at === 'arch-doc-render' && !(hasArch && facts.archDocs.length)) throw new Error(`READABLE_FAIL_AT=${at}：${hasArch ? '没配 archDocs' : '这个项目没有架构这一份'}，现有架构文档的页面不出，注入点没有可下手的地方`);
  const archDocs = hasArch ? renderArchDocs(facts.archDocs, { title: page.title }) : [];
  const design = renderDesign(facts, { title: page.title }); // 没有设计详述时是 null；算法设计的三个注入点没有可下手的地方也在里面报错
  const lv = linksView(facts); // 没有需求关联这一份时是 null；link-flip、link-module-drop 没有可下手的地方也在里面报错
  const arch = hasArch ? renderArch(facts, { title: page.title, docs: archDocs.map((d) => d.row), designOf: design?.ofModule ?? null, reqsOf: lv ? lv.ofModule : null }) : null;
  const db = renderDb(facts, page, arch ? { moduleOf: arch.moduleOf } : {}), spec = facts.spec ? renderSpec(facts.spec, { title: db.title }) : null;
  const test = renderTest(facts, { title: page.title, specPages: spec ? spec.stats.perPage : [], rowIds: lv !== null }); // 没有测试文件时是 null；两个注入点没有可下手的地方也在里面报错
  const links = lv && renderLinks(lv, { title: page.title, spec: facts.spec, specPages: spec ? spec.stats.perPage : [] });
  const biz = renderBiz(facts, { title: page.title, places: spec ? spec.places : null }), guide = renderGuide(facts, { title: page.title }); // 各自为 null；biz-rule-drop、guide-run-flip 没有可下手的地方也在里面报错
  const docs = [...(biz ? [biz.entry] : []), ...(guide ? [guide.entry] : []), db.entry, ...(arch ? [arch.entry] : []), ...(design ? [design.entry] : []), ...(test ? [test.entry] : []), ...(spec ? [spec.entry] : []), ...(links ? [links.entry] : [])];
  return { db, spec, arch, archDocs, design, test, biz, guide, links, files: [renderHome(db.title, docs), ...(biz ? biz.files : []), ...(guide ? guide.files : []), ...db.files, ...(arch ? arch.files : []), ...archDocs.flatMap((d) => d.files),
    ...(design ? design.files : []), ...(test ? test.files : []), ...(spec ? spec.files : []), ...(links ? links.files : [])] };
}

// build 末尾报事实的几行（原在入口的 cmdBuild，第 0 步一起搬来）：数据库设计一行恒有；页面出完才有的那几行（几页、隐去几处）仍在入口。
export function tallies(cfg, facts) {
  const cols = facts.tables.reduce((s, t) => s + t.columns.length, 0);
  const uses = Object.values(facts.usage).reduce((s, u) => [s[0] + u.writes.length, s[1] + u.reads.length], [0, 0]);
  const tally = `表 ${facts.tables.length} 张、列 ${cols} 个；未合并的动态定义 ${facts.unfolded.length}、未解析的语句 ${facts.unparsed.length}、定义冲突 ${facts.conflicts.length}、改了不存在的表 ${facts.orphanAlters.length}`
    + `；分 ${facts.groups.length} 组；代码里写 ${uses[0]} 处、读 ${uses[1]} 处，表名运行时拼的 ${facts.dynamic.length}、代码里建的表 ${facts.codeTables.length}、没扫成的文件 ${facts.unscanned.length}、项目判断里对不上的 ${facts.mapProblems.length}`
    + `；说明 ${Object.keys(facts.notes).length} 段（待更新 ${Object.values(facts.notes).filter((n) => n.state === 'stale').length}）、孤儿 ${facts.orphanNotes.length} 段`;
  // 架构这一行（第三期 Task 3.3）只在配了 codeRoots 时报：没配的项目不出架构这一份，报数与之前逐字相同。
  const a = facts.arch, archTally = cfg.codeRoots.length ? `架构：模块 ${a.modules.length} 个（${a.source === 'map' ? '取自项目判断' : '按目录分的，还没有项目判断'}）、未归属的文件 ${a.unassigned.length} 个`
    + `；循环依赖 ${a.cycles.length} 组、越层引用 ${a.upward.reduce((s, u) => s + u.pairs.length, 0)} 处、接口 ${facts.code.routes.length} 个、项目判断里对不上的 ${a.problems.length} 条`
    + `；没解析到的引用 ${facts.code.unresolved.length} 处、运行时才定的引用 ${facts.code.dynamic.length} 处` : null;
  // 测试设计这一行（第五期测试契约 B 节）只在有测试文件时报：没有的项目报数与之前逐字相同。按目录分的层 status 是 default；
  // 有项目判断而一层都没用上（id 全写错）时层是空的，照样算「取自项目判断」——按目录分的至少有一层。
  const t = facts.tests, n = (f) => t.files.filter(f).length, kind = (k) => n((x) => x.kind === k);
  const testTally = t ? `测试设计：测试文件 ${t.files.length} 个（pytest ${kind('pytest')}、js ${kind('js')}、shell ${kind('shell')}、other ${kind('other')}）`
    + `、分 ${t.layers.length} 层（${t.layers[0]?.status === 'default' ? '按目录分的，还没有项目判断' : '取自项目判断'}）`
    + `、读得出的用例 ${t.files.reduce((s, x) => s + (x.cases?.length ?? 0), 0)} 条、读不出用例的文件 ${n((x) => x.cases === null)} 个`
    + `；标了规则的文件 ${n((x) => x.rules.length)} 个、提到需求编号的文件 ${n((x) => x.reqs.length)} 个`
    + `；没归到哪一层的 ${t.unlayered.length} 个、分层对不上的 ${t.problems.length} 条` : null;
  // 业务入门与上手指南（第五期契约 B 节，Task 5.4）各一行，各自为 null 时不出：没有的项目报数与之前逐字相同。跑过的步骤算有用得上的记录的，通过与没通过都算。
  const b = facts.biz, gd = facts.guide, blocks = (docs) => docs.reduce((s, d) => s + d.blocks.length, 0), ran = gd ? gd.runs.filter((r) => r.latest).length : 0;
  const bizTally = b ? `业务入门：规则与例外 ${b.rules ? b.rules.blocks.length : 0} 块（${b.rules ? '取自需求规格' : facts.spec ? '需求规格里没有这一章' : '没配需求规格'}）`
    + `；口径库 ${b.domainDocs.length} 份、共 ${blocks(b.domainDocs)} 块` : null;
  const guideTally = gd ? `上手指南：现成的上手文档 ${gd.docs.length} 份、共 ${blocks(gd.docs)} 块；照着跑过的 ${ran} 步（四步里）、没跑过的 ${gd.runs.length - ran} 步、记录对不上的 ${gd.problems.length} 条` : null;
  // 需求关联（第五期契约 B 节，Task 5.5）一行，links 为 null 时不出：没有这一份的项目报数与之前逐字相同。人已确认、AI 提议只数现行的，
  // 待复核、未关联照 state 数，四个数加起来等于要列的条数。
  const lk = facts.links, cnt = (f) => lk.items.filter(f).length, cur = (s) => cnt((x) => x.state === 'current' && x.status === s);
  const linksTally = lk ? `需求关联：要列的需求 ${lk.items.length} 条（带编号 ${cnt((x) => reqIdOf(x.req) !== null)} 条）；人已确认 ${cur('confirmed')} 条、AI 提议 ${cur('proposed')} 条`
    + `、待复核 ${cnt((x) => x.state === 'review')} 条、未关联 ${cnt((x) => x.state === 'unlinked')} 条；对不上的 ${lk.problems.length} 条` : null;
  return { tally, archTally, testTally, bizTally, guideTally, linksTally };
}
