// check-design.mjs —— 核对的一项：算法设计这一份的页面与重新取的事实逐项相同（第五期契约 docs/readable-spec/phase5-design-contract.md E 节；规格 REQ-DOC-003、007）。
// 为什么有它：这一份最贵的错是页面上规则少了一条、或者「没有测试」「规则未成文」写错了而看不出来——接手的人没有 AI 工具、拿页面当真，
// 会照着错的去改代码。所以不信出页面的代码：架构稿 §3 禁边，这里不 import render/ 下的任何东西，页面靠 check-read.mjs 照 D 节末尾的
// 「读回标记」读回来（各段 data-section、一行一条 data-row、要比的格子 data-k），与入口重新取的 facts.designDocs、facts.designOrphanTags、
// facts.arch.modules[i].designDocs 比。三项：
//   1 每份设计详述逐块零丢失：照现有的架构文档的办法，每一份跑需求规格那一项（check-spec.mjs 的 specFacts），页面在 design/doc-<两位序号>/ 下，
//     kind 把 spec- 换成 design-doc-，where 里写明是哪一份的路径，说明里有来源的行号；
//   2 算法设计首页与各份规则表的行：报数的四个数、设计详述一览、模块一览（有架构这一份才有）、结构缺口、对不上的测试标签；规则表的现行规则
//     （编号与它链到的地址、标题、「代码」「常量」、测试的个数与每一个的文件和行号、行上的 data-anchor）与已取代的规则（连行号）。
//     行不多不少，每格显示的字与事实相同；
//   3 架构模块页「设计详述：」那一行：链到的那几份（data-row 是来源路径）、各自链到的地址与文件个数，或「规则未成文」，与事实相同。
// 页面上显示的是隐去后的字（D 节），所以比之前事实这一边也过隐去、压空白；data-row 的值照页面的写法——路径、规则与标签的编号都是隐去后的。
// 「代码」「常量」两栏页面上去了行内记号：事实这一边先隐去、再去记号（check-read.mjs 的 plainMarks，核对器自己的那一份），与出页面那边同一个先后。
// 编号链到哪（D 节）这里自己判断：规则标题那一行在重新切的块里是不是一块标题——是，就到章页上找那一块（data-block 是块的序号）、读它的 id，
// 链接该指「章页的文件名#id」；不是（两处对围栏的认法不同），编号不该带链接，结构缺口里该多一条。不看出页面那边算好的任何地址。
// 页面上的文档名取自换排后的一级标题，这里不比名字：模块一览「哪几份」那一格比的是去掉文档名之后的字（路径、几个文件在范围内）与各份链到的地址。
// 项目没有设计详述时这一项什么都不做、摘要里也不多一句，check 的输出与加它之前逐字节相同。
// 测试注入点在出页面那一侧（render/design.mjs、render/design-rules.mjs）：design-doc-render 由第 1 项拦下，design-rule-drop、design-module-flip 由第 2 项拦下。
import { cmp } from './model.mjs';
import { redact } from './sensitive.mjs';
import { findAll, textOf, squash, sectionRows, plainMarks } from './check-read.mjs';
import { shown, opt, differ } from './check-arch-rows.mjs';
import { specFacts } from './check-spec.mjs';

const HOME = 'design/index.html', MOD_PAGE = /^arch\/m-[^/]*\.html$/;
// 契约 D 节：第 i 份（按文件名排，从 01 起）在 design/doc-<两位序号>/ 下——照契约自己推，不借出页面的代码。
const docDir = (i) => `design/doc-${String(i + 1).padStart(2, '0')}`;
const red = (s) => redact(String(s)).text;
const NO_CELL = '（没有这一格）';
const LABEL = {
  key: '来源的路径', scope: '代码范围', rules: '现行规则的条数', untested: '没有测试的条数', superseded: '已取代的条数', module: '模块', has: '有没有设计详述', docs: '哪几份',
  detail: '缺口', id: '编号', title: '标题', code: '「代码」', constants: '「常量」', tests: '测试的个数', at: '在哪', anchor: '行上的 data-anchor', why: '怎么对不上',
  link: '编号链到的地址', testsAt: '守着它的测试', line: '在设计详述的第几行', links: '各份链到的地址',
};
// 对不上的测试标签那一段第三格的三种说法（D 节）：标的是已取代的编号，编号在被 ignore 排掉的那一份里，或者哪里都没有这个编号。
const orphanWhy = (t) => (t.superseded ? '标的是已取代的编号' : t.excluded ? '这个编号在被 ignore 排除的那一份设计详述里' : '所有设计详述的现行规则与取代记录里都没有这个编号');
// D 节：模块一览与模块页上每一份后面的那一句。
const within = (m, x) => `这个模块 ${m.files.length} 个文件里 ${x.files} 个在它的代码范围内`;
const isA = (n) => n.tag === 'a', hrefs = (n) => findAll(n, isA).map((a) => a.attrs.href ?? '').join('、');
const NO_PLACE = '（章页上没有这一块）';

// 第 i 份的规则各链到哪（见文件头）：规则标题的行号 → 「s-<两位章号>.html#<那一块的 id>」；那一行不是一块标题的不在里面，
// 是标题而章页上读不到那一块的记 NO_PLACE（页面缺了块由第 1 项去报，这里只让链接对不上）。
function placesOf(rd, d, i) {
  const PAGE = new RegExp(`^${docDir(i)}/s-\\d+\\.html$`), at = new Map();
  for (const rel of rd.html.filter((r) => PAGE.test(r))) {
    for (const n of findAll(rd.tree(rel), (x) => x.attrs['data-block'] !== undefined)) if (!at.has(n.attrs['data-block'])) at.set(n.attrs['data-block'], `${rel.slice(docDir(i).length + 1)}#${n.attrs.id ?? ''}`);
  }
  return new Map(d.blocks.filter((b) => b.kind === 'heading').map((b) => [b.line, at.get(String(b.n)) ?? NO_PLACE]));
}
// 找不到落点的规则在结构缺口里各多一条（D 节的原话），接在事实的缺口后面：先现行的、再已取代的。
const unplaced = (d, places) => [...d.rules, ...d.superseded].filter((r) => !places.has(r.line)).map((r) => `规则 ${r.id}（第 ${r.line} 行）在章页上找不到对应的那一块`);

// 一段里的行与事实比。want：[{ key, at, k }]——key 配 data-row，at 是给人看的这一行（编号、来源的路径与行号），k 只放该有的格子。
// 段恰有一处（expect 为 0 时不该出现）；行按 data-row 配，同一个键的按先后一一配，少了、多了各报；配上的逐格比，
// 要求有的没有、不该有的有、显示的字不同、出现了没列的 data-k 都报。read 给了时先用它把读回的一行换成要比的格子（模块一览、规则表用）。
// 交回读回了几行（摘要里报数用）。
function rows(tree, name, what, fields, want, add, { expect = 1, read = (r) => r.k } = {}) {
  const s = sectionRows(tree, name);
  if (!expect) { if (s.sections) add(`「${what}」这一段（data-section="${name}"）不该出现：来源里没有这一段的内容`); return 0; }
  if (s.sections !== 1) add(`「${what}」这一段（data-section="${name}"）${s.sections ? `出现了 ${s.sections} 处` : '不见了'}`);
  if (!s.sections) return 0;
  const group = (xs) => { const m = new Map(); for (const x of xs) (m.get(x.key) ?? m.set(x.key, []).get(x.key)).push(x); return m; };
  const got = group(s.rows), exp = group(want);
  for (const [key, list] of exp) {
    const have = got.get(key) ?? [];
    if (have.length < list.length) add(`${what}少了 ${list.length - have.length} 行：${list.slice(have.length).map((w) => w.at).join('、')}页面上没有`);
    if (have.length > list.length) add(`${what}里${list[0].at}多出 ${have.length - list.length} 行（data-row="${red(key)}" 该恰好 ${list.length} 行）`);
    list.slice(0, have.length).forEach((w, i) => {
      const k = read(have[i]);
      const diff = fields.map((f) => { const g = k[f] ?? NO_CELL, x = w.k[f] ?? NO_CELL; return g === x ? null : `${LABEL[f]}：${differ(g, x)}`; }).filter(Boolean);
      const odd = Object.keys(k).filter((f) => !fields.includes(f)).sort(cmp);
      if (odd.length) diff.push(`行里有没列进核对的格子：${odd.map((f) => `data-k="${f}"`).join('、')}`);
      if (diff.length) add(`${what}${w.at}的${diff.join('；')}`);
    });
  }
  for (const [key, list] of got) if (!exp.has(key)) add(`${what}多了 ${list.length} 行「${red(key)}」，来源里没有：来源改了没重出，或者有人手改了页面`);
  return s.rows.length;
}

const untested = (d) => d.rules.filter((r) => !r.tests.length).length;
const docAt = (d) => `「${red(d.file)}」`;

// 算法设计首页（D 节第 1 条）：报数的四个数、设计详述一览、模块一览、有缺口才出的两段。
function indexFacts(tree, facts, places, add) {
  const docs = facts.designDocs, mods = facts.arch?.modules ?? [], sum = (f) => docs.reduce((s, d) => s + f(d), 0);
  const tally = findAll(tree, (n) => n.attrs['data-section'] === 'tally');
  if (tally.length !== 1) add(`开头报数的那一句（data-section="tally"）${tally.length ? `出现了 ${tally.length} 处` : '不见了'}`);
  else {
    const want = { docs: docs.length, rules: sum((d) => d.rules.length), untested: sum(untested), superseded: sum((d) => d.superseded.length) };
    const name = { docs: '设计详述的份数', rules: '现行规则的条数', untested: '没有测试的条数', superseded: '已取代的条数' };
    for (const f of Object.keys(want)) {
      const cells = findAll(tally[0], (n) => n.attrs['data-k'] === f), got = cells.length ? cells.map((c) => textOf(c)).join(' | ') : NO_CELL;
      if (got !== String(want[f])) add(`开头报数的那一句里${name[f]}（data-k="${f}"）：${differ(got, String(want[f]))}`);
    }
  }
  rows(tree, 'docs', '设计详述一览', ['key', 'scope', 'rules', 'untested', 'superseded'], docs.map((d) => ({
    key: red(d.file), at: docAt(d),
    k: { key: shown(d.file), scope: squash(d.scope.map(red).join('、')), rules: String(d.rules.length), untested: String(untested(d)), superseded: String(d.superseded.length) },
  })), add);
  // 模块一览：「哪几份」那一格比去掉文档名（链接里的字，取自换排后的标题，不在这里比）之后的字——每份的路径与几个文件在范围内——
  // 与各份链到的地址；没有这一格的照样报。
  const idx = new Map(docs.map((d, i) => [d.file, i]));
  const paths = (r) => { const c = findAll(r.node, (n) => n.attrs['data-k'] === 'docs'); return c.length ? { docs: c.map((x) => textOf(x, isA)).join(' | '), links: c.map(hrefs).join(' | ') } : {}; };
  rows(tree, 'modules', '模块一览', ['module', 'has', 'docs', 'links'], mods.map((m) => {
    const list = m.designDocs ?? [];
    return { key: m.id, at: `模块「${red(m.id)}」`, k: { module: squash(m.id), has: list.length ? '有' : '规则未成文',
      docs: list.map((x) => `${shown(x.file)}，${within(m, x)}`).join(' '), links: list.map((x) => `${docDir(idx.get(x.file)).slice('design/'.length)}/index.html`).join('、') } };
  }), add, { expect: mods.length ? 1 : 0, read: (r) => ({ ...r.k, ...paths(r) }) });
  const gaps = docs.flatMap((d, n) => [...d.gaps, ...unplaced(d, places[n])].map((g, i) => ({ key: `${red(d.file)} ${i + 1}`, at: `${docAt(d)}的第 ${i + 1} 条`, k: { detail: shown(g) } })));
  rows(tree, 'gaps', '结构缺口', ['detail'], gaps, add, { expect: gaps.length ? 1 : 0 });
  const orphans = facts.designOrphanTags.map((t) => ({
    key: `${red(t.id)} ${red(t.file)}:${t.line}`, at: `「${red(t.id)}」（${red(t.file)} 第 ${t.line} 行）`,
    k: { id: shown(t.id), at: squash(`${red(t.file)} 第 ${t.line} 行`), superseded: orphanWhy(t) },
  }));
  rows(tree, 'orphanTags', '对不上的测试标签', ['id', 'at', 'superseded'], orphans, add, { expect: orphans.length ? 1 : 0 });
}

// 一份的规则表（D 节「每一份另出一页规则表」）：现行规则每条一行、已取代的每条一行。交回页面上读回了几条现行规则。
function rulesFacts(tree, d, places, add) {
  const at = (r) => `「${red(r.id)}」（${red(d.file)} 第 ${r.line} 行）`;
  // 编号链到的地址：编号那一格里链接的 href，没有链接就没有这一项；守着它的测试：行里每个 <li> 一个「文件 第几行」，照页面的先后。
  const link = (r) => { const c = findAll(r.node, (n) => n.attrs['data-k'] === 'id'); return c.some((x) => findAll(x, isA).length) ? c.map(hrefs).join(' | ') : undefined; };
  const field = (s) => (s === '' ? undefined : squash(plainMarks(red(s))));
  const read = rows(tree, 'rules', '现行规则', ['id', 'link', 'title', 'code', 'constants', 'tests', 'testsAt', 'anchor'], d.rules.map((r) => ({
    key: red(r.id), at: at(r),
    // 「代码」「常量」为空的写「没写」、没有测试的写「没有测试」，都不带 data-k（D 节读回标记）。
    k: opt({ id: shown(r.id), link: places.get(r.line), title: shown(r.title), code: field(r.code), constants: field(r.constants),
      tests: r.tests.length ? String(r.tests.length) : undefined, testsAt: r.tests.length ? r.tests.map((t) => squash(`${red(t.file)} 第 ${t.line} 行`)).join('、') : undefined, anchor: `rule:${red(r.id)}` }),
  })), add, { read: (r) => { const li = findAll(r.node, (n) => n.tag === 'li'); return opt({ ...r.k, link: link(r), testsAt: li.length ? li.map((x) => textOf(x)).join('、') : undefined, anchor: r.node.attrs['data-anchor'] }); } });
  rows(tree, 'superseded', '已取代的规则', ['id', 'link', 'title', 'line'], d.superseded.map((r) => ({
    key: red(r.id), at: at(r), k: opt({ id: shown(r.id), link: places.get(r.line), title: shown(r.title), line: `第 ${r.line} 行` }),
  })), add, { expect: d.superseded.length ? 1 : 0, read: (r) => opt({ ...r.k, link: link(r) }) });
  return read;
}

// 架构模块页「设计详述：」那一行（D 节）：一份一个 data-row（隐去之后的来源路径），里面是链到那一份清单页的链接与括号里的文件个数；一份都没有的是 data-k="none"。模块页认 <main data-anchor="module:<id>">；
// 页面缺了、认不出是哪个模块的，由架构那一项去报，这里不重复。
function moduleLines(rd, facts, label, out) {
  const byId = new Map((facts.arch?.modules ?? []).map((m) => [m.id, m])), idx = new Map(facts.designDocs.map((d, i) => [d.file, i]));
  for (const rel of rd.html.filter((r) => MOD_PAGE.test(r))) {
    const tree = rd.tree(rel), main = findAll(tree, (n) => n.tag === 'main' && String(n.attrs['data-anchor'] ?? '').startsWith('module:'))[0];
    const m = main && byId.get(main.attrs['data-anchor'].slice('module:'.length));
    if (!m) continue;
    const add = (detail) => out.push({ kind: 'design-module', where: `${label}${rel}`, detail: `模块「${red(m.id)}」的「设计详述：」那一行（data-section="designDocs"）${detail}` });
    const secs = findAll(tree, (n) => n.attrs['data-section'] === 'designDocs');
    if (secs.length !== 1) { add(secs.length ? `出现了 ${secs.length} 处` : '不见了'); continue; }
    // 每一份比三样：路径、链到的地址、链接后面的字（括号里的文件个数；链接里的文档名不比）。
    const got = findAll(secs[0], (n) => n.attrs['data-row'] !== undefined).map((n) => `${n.attrs['data-row']} → ${hrefs(n)} ${textOf(n, isA)}`).sort(cmp);
    const none = findAll(secs[0], (n) => n.attrs['data-k'] === 'none').length > 0;
    const want = (m.designDocs ?? []).map((x) => `${red(x.file)} → ../${docDir(idx.get(x.file))}/index.html （${within(m, x)}）`).sort(cmp);
    const say = (list, flag) => `${list.length ? list.map((f) => `「${red(f)}」`).join('、') : ''}${flag ? `${list.length ? '，又写了' : ''}「规则未成文」` : list.length ? '' : '（什么都没写）'}`;
    if (got.join('\u0001') !== want.join('\u0001') || none !== !want.length) add(`与事实不同：页面上是${say(got, none)}，来源是${say(want, !want.length)}`);
  }
}

// rd：核对器的目录读取器；facts：入口重新取的文档模型；label：给人看的位置前缀。
// 交回 problems 与摘要要的三个数（设计详述几份、现行规则几条、页面上读回几条）；没有设计详述的项目 summary 为 null。
export function designFacts(rd, facts, label) {
  const docs = facts.designDocs ?? [], problems = [];
  if (!docs.length) return { problems, summary: null };
  let read = 0;
  const pageOf = (rel, kind, tag, run) => {
    const where = `${label}${rel}${tag}`;
    if (!rd.html.includes(rel)) { problems.push({ kind, where, detail: '这一页不在：算法设计这一份的页面没出全，或者被删了' }); return; }
    run(rd.tree(rel), (detail) => problems.push({ kind, where, detail }));
  };
  const places = docs.map((d, i) => placesOf(rd, d, i));
  docs.forEach((d, i) => {
    const tag = ` · 设计详述 ${red(d.file)}`;
    for (const p of specFacts(rd, d, label, { dir: docDir(i), tag }).problems) problems.push({ ...p, kind: p.kind.replace(/^spec-/, 'design-doc-') });
    pageOf(`${docDir(i)}/rules.html`, 'design-rules', tag, (tree, add) => { read += rulesFacts(tree, d, places[i], add); });
  });
  pageOf(HOME, 'design-index', '', (tree, add) => indexFacts(tree, facts, places, add));
  moduleLines(rd, facts, label, problems);
  return { problems, summary: { docs: docs.length, rules: docs.reduce((s, d) => s + d.rules.length, 0), read } };
}

export const designLine = (s) => (s ? `；算法设计 ${s.docs} 份、规则 ${s.rules} 条，页面上读回 ${s.read} 条` : '');
