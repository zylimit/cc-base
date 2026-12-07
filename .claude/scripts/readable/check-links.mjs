// check-links.mjs —— 核对的一项：需求关联这一份的页面与各模块页「实现的需求：」那一行，同重新取的事实逐项相同
// （第五期需求关联契约 docs/readable-spec/phase5-links-contract.md E 节；需求 REQ-DOC-005、007；架构稿 ADR-4）。
// 为什么有它：这一份最贵的错是档位写错——AI 提议的写成「人已确认」，读者拿它当人看过的——与关联指向不存在的东西没人报。
// 所以不信出页面的代码：架构稿 §3 禁边，这里不 import render/ 下的任何东西，页面靠 check-read.mjs 照 D 节的读回标记读回来
// （各段 data-section、一行一条 data-row、要比的格子 data-k），与入口重新取的 facts.links 比：
//   需求关联首页：开头报数的七个数；表里每条需求一行、不多不少，每行带一个页内唯一的 id；显示的需求（编号或头一句）与它链到的需求规格那一块、
//     实现它的模块（标题与 id）与链到的模块页、档位、依据、数据存哪的张数与每张表（收进可展开区的也算）与链到的表页、
//     怎么验的那句话（含测试文件的个数）与链到的测试设计需求表那一行；有才出的对不上的逐条比。
//   各模块页：「实现的需求：」那一行逐条比锚点、链到需求关联那一页的哪一行、显示的「编号或头一句（档位）」；一条都没有的写「没有关联到需求」。
// 该链到哪这里自己从页面推：需求规格那一块到 spec/ 下各章页找 data-anchor 是这条锚点（隐去之后）的那一块、读它的 id；模块页、表页认页面上的
// <main data-anchor="module:<id>">、<main data-anchor="table:<表名>">；测试设计需求表与需求关联表的那一行读页面上那一行的 id——不看出页面那边算好的任何地址。
// 关联指向不存在的东西（A 节 ② 需求找不到、⑤ 模块找不到，取事实那一侧记在 links.dangling 里）另交一份 dangling，kind link-dangling，
// 只由 check 报进清单（E 节）：build 照出页面，落盘前的自检不因它拦；where 与说明同页面一样过隐去——check 的人读输出与 --json 会被贴进日志与派单。
// 别的对不上的（③ 挂在按位置起的锚点上的，指的那一块还在，也在其中）只上页面，这里只比页面上那一段列得对不对。
// 项目没有需求关联这一份时这一项什么都不做，摘要只多 links: null，check 的人读输出与加它之前逐字节相同。
// 测试注入点在出页面那一侧（render/req-links.mjs）：link-flip 由首页那一部分拦下，link-module-drop 由模块页那一部分拦下。kind 一律以 link- 开头。
import { cmp } from './model.mjs';
import { reqIdOf } from './model-spec.mjs';
import { findAll, textOf } from './check-read.mjs';
import { key as red, shown, opt, differ, NO_CELL, isA, hrefs, rows as rowsOf } from './check-arch-rows.mjs';

const HOME = 'links/index.html', TEST_HOME = 'test/index.html', MAP = 'docs/readable-src/map.json';
const MOD_PAGE = /^arch\/m-[^/]*\.html$/, TABLE_PAGE = /^db\/t-[^/]*\.html$/, SPEC_PAGE = /^spec\/s-\d+\.html$/;
const STATE = { confirmed: '人已确认', proposed: 'AI 提议', review: '待复核', unlinked: '未关联' };
// 档位照事实自己判断（读者靠它知道该信几分）：现行的照 status，待复核、未关联照 state。
const stateOf = (x) => (x.state === 'current' ? STATE[x.status] : STATE[x.state]);
const LABEL = {
  items: '要列的需求条数', numbered: '带编号的条数', confirmed: '人已确认的条数', proposed: 'AI 提议的条数', review: '待复核的条数', unlinked: '未关联的条数', problems: '对不上的条数',
  req: '需求', reqLink: '需求链到的地址', module: '实现它的模块', moduleLink: '模块链到的地址', state: '档位', basis: '依据', tableCount: '数据存哪的张数',
  table: '数据存哪的表', tableLink: '表链到的地址', noTable: '「没有读写的表」', verify: '怎么验', verifyLink: '怎么验链到的地址', where: '在哪', problem: '怎么对不上',
};
const FIELDS = ['req', 'reqLink', 'module', 'moduleLink', 'state', 'basis', 'tableCount', 'table', 'tableLink', 'noTable', 'verify', 'verifyLink'];
const rows = (tree, name, what, fields, want, add, o = {}) => rowsOf(tree, name, what, fields, want, add, { ...o, label: LABEL });
// 带某个 data-k 的那些格子里的链接（格子本身是链接的也算），按先后用顿号连起来；一个都没有就没有这一项。
const linkOf = (node, key) => {
  const a = findAll(node, (n) => n.attrs['data-k'] === key).flatMap((x) => (isA(x) ? [x] : findAll(x, isA)));
  return a.length ? a.map((x) => x.attrs.href ?? '').join('、') : undefined;
};
const sections = (tree, name) => findAll(tree, (n) => n.attrs['data-section'] === name);
const rowsIn = (node) => findAll(node, (n) => n.attrs['data-row'] !== undefined);

// 该链到哪（见文件头），都从页面上读：spec 是锚点 → 章页上那一块，module、table 是模块 id、表名 → 那一页，test 是测试设计需求表的 data-row → 那一行。
// 同一个锚点只认头一处（页面按文件名排，同测试设计的 reqPlaces）。地址都相对 links/、arch/ 这一层目录（前面接 ../）。
function places(rd) {
  const out = { spec: new Map(), module: new Map(), table: new Map(), test: new Map() };
  const put = (m, key, href) => { if (key !== undefined && !m.has(key)) m.set(key, href); };
  for (const rel of [...rd.html].sort(cmp)) {
    if (SPEC_PAGE.test(rel)) for (const n of findAll(rd.tree(rel), (x) => x.attrs['data-block'] !== undefined)) put(out.spec, n.attrs['data-anchor'], `../${rel}#${n.attrs.id ?? ''}`);
    const kind = MOD_PAGE.test(rel) ? 'module' : TABLE_PAGE.test(rel) ? 'table' : null;
    if (kind) for (const n of findAll(rd.tree(rel), (x) => x.tag === 'main' && String(x.attrs['data-anchor'] ?? '').startsWith(`${kind}:`))) put(out[kind], n.attrs['data-anchor'].slice(kind.length + 1), `../${rel}`);
  }
  if (rd.html.includes(TEST_HOME)) for (const s of sections(rd.tree(TEST_HOME), 'reqs')) for (const r of rowsIn(s)) put(out.test, r.attrs['data-row'], `../${TEST_HOME}#${r.attrs.id ?? ''}`);
  return out;
}

// 一条需求在表里该是什么样（D 节第 2 段）：未关联的只有需求、档位（四格并成的那一格）与怎么验三样；页面上显示的是隐去后的字，这边也过隐去、压空白。
function want(x, title, at) {
  const linked = x.state !== 'unlinked', id = reqIdOf(x.req), t = linked ? x.tables : [], paged = t.filter((n) => at.table.has(n));
  return {
    key: red(x.req), at: `「${red(x.req)}」`,
    k: opt({
      req: shown(x.label), reqLink: at.spec.get(red(x.req)),
      module: linked ? x.modules.map((m) => shown(`${title.get(m)} ${m}`)).join(' | ') : undefined,
      moduleLink: linked ? x.modules.map((m) => at.module.get(m) ?? '（这个模块没有页）').join('、') : undefined,
      state: stateOf(x), basis: linked ? shown(x.basis) : undefined,
      tableCount: t.length ? String(t.length) : undefined, table: t.length ? t.map(shown).join(' | ') : undefined,
      tableLink: paged.length ? paged.map((n) => at.table.get(n)).join('、') : undefined, noTable: linked && !t.length ? '没有读写的表' : undefined,
      verify: id === null ? '—' : x.tests === null ? '没有测试设计' : !x.tests ? '没有测试提到它' : `测试设计里 ${x.tests} 个测试文件提到它`,
      verifyLink: id !== null && x.tests ? at.test.get(red(id)) ?? '（测试设计需求表里没有这一行）' : undefined,
    }),
  };
}

// 开头报数的那一句（D 节第 1 段）：段恰有一处，七个数各同事实，不多出别的 data-k。
function tally(tree, nums, add) {
  const secs = sections(tree, 'tally');
  if (secs.length !== 1) { add(`开头报数的那一句（data-section="tally"）${secs.length ? `出现了 ${secs.length} 处` : '不见了'}`); return; }
  const got = new Map();
  for (const n of findAll(secs[0], (x) => x.attrs['data-k'] !== undefined)) { const f = n.attrs['data-k']; got.set(f, got.has(f) ? `${got.get(f)} | ${textOf(n)}` : textOf(n)); }
  for (const [f, x] of Object.entries(nums)) { const g = got.get(f) ?? NO_CELL; if (g !== String(x)) add(`开头报数的那一句里${LABEL[f]}（data-k="${f}"）：${differ(g, String(x))}`); }
  const odd = [...got.keys()].filter((f) => !Object.hasOwn(nums, f)).sort(cmp);
  if (odd.length) add(`开头报数的那一句里有没列进核对的格子：${odd.map((f) => `data-k="${f}"`).join('、')}`);
}

// 需求关联首页（D 节）：交回表里读回了几行，与「需求关联表那一行 → 链过去的地址」（模块页那一行要比的）。
function indexFacts(tree, facts, at, add) {
  const lk = facts.links, cnt = (f) => lk.items.filter(f).length, cur = (s) => cnt((x) => x.state === 'current' && x.status === s);
  tally(tree, { items: lk.items.length, numbered: cnt((x) => x.req.startsWith('req:')), confirmed: cur('confirmed'), proposed: cur('proposed'),
    review: cnt((x) => x.state === 'review'), unlinked: cnt((x) => x.state === 'unlinked'), problems: lk.problems.length }, add);
  const title = new Map(facts.arch.modules.map((m) => [m.id, m.title]));
  const read = rows(tree, 'reqs', '需求关联表', FIELDS, lk.items.map((x) => want(x, title, at)), add,
    { read: (r) => opt({ ...r.k, reqLink: linkOf(r.node, 'req'), moduleLink: linkOf(r.node, 'module'), tableLink: linkOf(r.node, 'table'), verifyLink: linkOf(r.node, 'verify') }) });
  rows(tree, 'problems', '对不上的', ['where', 'problem'], lk.problems.map((p, i) => ({ key: red(p.where), at: `第 ${i + 1} 条（${red(p.where)}）`, k: { where: shown(p.where), problem: shown(p.problem) } })),
    add, { expect: lk.problems.length ? 1 : 0 });
  // 每一行带一个页内唯一的 id（D 节第 2 段）：模块页那一行靠它链过来，没有或重了都报。
  const rowAt = new Map(), ids = new Set();
  for (const s of sections(tree, 'reqs')) for (const r of rowsIn(s)) {
    const id = r.attrs.id, key = r.attrs['data-row'];
    if (!id) add(`需求关联表「${key}」那一行没有 id，模块页那一行链不过来`);
    else if (ids.has(id)) add(`需求关联表「${key}」那一行的 id「${id}」与前面的行重了，模块页那一行链过来分不清是哪一行`);
    else { ids.add(id); if (!rowAt.has(key)) rowAt.set(key, `../${HOME}#${id}`); }
  }
  return { read, rowAt };
}

// 各模块页「实现的需求：」那一行（D 节）：逐条比锚点、链到的地址与显示的字，按需求规格里的先后；一条都没有的是 data-k="none"。
// 模块页认 <main data-anchor="module:<id>">；页面缺了、认不出是哪个模块的，由架构那一项去报，这里不重复（同算法设计的「设计详述：」那一行）。
function moduleLines(rd, facts, rowAt, label, out) {
  const byId = new Map(facts.arch.modules.map((m) => [m.id, m]));
  const say = (list, none) => [...list, ...none].map((x) => `「${x}」`).join('、') || '（什么都没写）';
  for (const rel of rd.html.filter((r) => MOD_PAGE.test(r)).sort(cmp)) {
    const tree = rd.tree(rel), main = findAll(tree, (n) => n.tag === 'main' && String(n.attrs['data-anchor'] ?? '').startsWith('module:'))[0];
    const m = main && byId.get(main.attrs['data-anchor'].slice('module:'.length));
    if (!m) continue;
    const add = (detail) => out.push({ kind: 'link-module', where: `${label}${rel}`, detail: `模块「${red(m.id)}」的「实现的需求：」那一行（data-section="reqs"）${detail}` });
    const secs = sections(tree, 'reqs');
    if (secs.length !== 1) { add(secs.length ? `出现了 ${secs.length} 处` : '不见了'); continue; }
    const got = rowsIn(secs[0]).map((n) => `${n.attrs['data-row']} → ${hrefs(n)} ${textOf(n)}`), none = findAll(secs[0], (n) => n.attrs['data-k'] === 'none').map((n) => textOf(n));
    const exp = (m.reqs ?? []).map((x) => `${red(x.req)} → ${rowAt.get(red(x.req)) ?? '（需求关联那一页上没有这一行）'} ${shown(`${x.label}（${stateOf(x)}）`)}`), expNone = exp.length ? [] : ['没有关联到需求'];
    if (got.join('\u0001') !== exp.join('\u0001') || none.join('\u0001') !== expNone.join('\u0001')) add(`与事实不同：页面上是${say(got, none)}，来源是${say(exp, expNone)}`);
  }
}

// rd：核对器的目录读取器；facts：入口重新取的文档模型；label：给人看的位置前缀。
// 交回 problems、dangling（只给 check 报，见文件头）与摘要要的两个数（要列的需求几条、页面上读回几行）；没有这一份的项目 summary 为 null。
export function linkFacts(rd, facts, label) {
  const lk = facts.links, problems = [];
  if (!lk) return { problems, dangling: [], summary: null };
  let read = 0, rowAt = new Map();
  const where = `${label}${HOME}`, add = (detail) => problems.push({ kind: 'link-index', where, detail });
  if (!rd.html.includes(HOME)) add('这一页不在：需求关联这一份的页面没出，或者被删了');
  else ({ read, rowAt } = indexFacts(rd.tree(HOME), facts, places(rd), add));
  moduleLines(rd, facts, rowAt, label, problems);
  // where 与说明都过隐去（E 节）：说明里引着写错的原值，同页面上「对不上的」那一段一样不带出去。
  const dangling = lk.problems.filter((p) => lk.dangling.includes(p.where))
    .map((p) => ({ kind: 'link-dangling', where: red(`${MAP} ${p.where}`), detail: red(`${p.problem}——关联指向不存在的东西（需求删了或模块拆了），挂着的这一条要改好或删掉`) }));
  return { problems, dangling, summary: { reqs: lk.items.length, read } };
}

export const linkLine = (s) => (s ? `；需求关联 ${s.reqs} 条，页面上读回 ${s.read} 行` : '');
