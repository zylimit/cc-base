// check-test.mjs —— 核对的一项：测试设计这一份的页面与重新取的事实逐项相同（第五期测试契约 docs/readable-spec/phase5-test-contract.md E 节；规格 REQ-DOC-008、007）。
// 为什么有它：这一份最贵的错是「有测试守着」写成了没有、或者反过来——接手的 3 个测试拿它定先往哪里补测试，写错了就补错地方。
// 所以不信出页面的代码：架构稿 §3 禁边，这里不 import render/ 下的任何东西，页面靠 check-read.mjs 照 D 节的读回标记读回来
// （各段 data-section、一行一条 data-row、要比的格子 data-k），与入口重新取的 facts.tests 比：行不多不少、每行的数相同，
// 显示出来的字也比、不只比属性（第三期契约「键不许只放在属性里」）。比的是：
//   首页：开头报数的四个数；分层一览表头的出处标记、按目录分时表头上方那段明说（有 testLayers 时不该出）；每层的 id、层名与它链到的层页、
//     文件数、用例数、读不出用例的文件数、「怎么跑」那一格的字与它旁边的出处标记；需求表每条需求的编号与它链到的需求规格那一块、
//     提到它的测试文件的个数与每一个（或「没有测试提到它」）；规则表每份设计详述的路径、三个数与链到算法设计那一份规则表的地址；
//     有才出的没归层的文件与分层对不上的；导读 doc:test 的说明区（照老规矩，借 check-db.mjs 的 noteRegions）。
//   各层页：标题、开头报数、「怎么跑」与它旁边的出处标记、每个文件的路径与种类、用例的个数与每个名字（或读不出用例的那句）、标的规则编号、提到的需求编号。
// 出处标记这里照事实自己判断（E 节：接手的测试靠它判断分层有没有人定过）：层的 status 是 default 的是按目录分的，proposed、confirmed 是提议的、
// 已确认的；表头那一个，按目录分的标按目录分，层层都已确认的标已确认，别的标提议。
// 需求编号该链到哪这里自己判断：到 spec/ 下各章页上找 data-anchor 是 req:<编号> 的那一块、读它的 id，不看出页面那边算好的任何地址。
// 页面上显示的是隐去后的字，比之前事实这一边也过隐去、压空白；data-row 的值照页面的写法（隐去之后的路径与编号）。
// 一段里的行怎么配、怎么报，与算法设计那一份同一份比法（check-arch-rows.mjs 的 rows），这里只交各格的叫法。
// 项目没有测试设计这一份（一个测试文件都没有）时这一项什么都不做、摘要里也不多一句，check 的输出与加它之前逐字节相同。
// 测试注入点在出页面那一侧（render/test.mjs）：test-layer-drop、test-req-flip 都由首页那一部分拦下。kind 一律以 test- 开头，
// 只有说明区照说明的老规矩报 note-mismatch（同架构首页的 doc:arch）。
import { cmp } from './model.mjs';
import { findAll, textOf } from './check-read.mjs';
import { key as red, shown, opt, differ, NO_CELL, isA, hrefs, rows as rowsOf } from './check-arch-rows.mjs';
import { noteRegions } from './check-db.mjs';

const HOME = 'test/index.html', LAYER_PAGE = /^test\/layer-[^/]*\.html$/, SPEC_PAGE = /^spec\/s-\d+\.html$/;
// D 节：每层一页 test/layer-<id>.html，规则表在 design/doc-<两位序号>/rules.html（第 i 份设计详述，按文件名排）——照契约自己推，不借出页面的代码。
const layerPage = (id) => `test/layer-${id}.html`, rulesHref = (i) => `../design/doc-${String(i + 1).padStart(2, '0')}/rules.html`;
const NONE = '没有测试提到它', UNSAID = '未写明';
// D 节「每层一页」读不出用例的两种说法：shell 与 other 本来就读不出（这类）；pytest、js 是这一个文件读不出（词法切不动、文件读不了）。
const unread = (f) => (f.kind === 'pytest' || f.kind === 'js' ? '这个文件读不出用例' : '这类文件读不出用例');
// 出处标记（E 节）与按目录分时那段明说里 A 节的原话。
const JUDGED = { proposed: '项目判断 · AI 提议', confirmed: '项目判断 · 人已确认', default: '项目判断 · 按目录分的' };
const BY_DIR = '按目录分的，还没有项目判断';
const byDir = (t) => t.layers.some((l) => l.status === 'default');
const head = (t) => (byDir(t) ? 'default' : t.layers.length && t.layers.every((l) => l.status === 'confirmed') ? 'confirmed' : 'proposed');
const LABEL = {
  files: '测试文件的个数', layers: '层数', cases: '读得出的用例条数', unread: '读不出用例的文件个数', layer: '层的 id', title: '层名', link: '链到的地址', run: '「怎么跑」',
  judged: '出处标记', byDir: '按目录分的那段明说', req: '需求编号', count: '测试文件或用例的个数', file: '提到它的测试文件', none: '「没有测试提到它」', key: '路径',
  rules: '现行规则的条数', tested: '有测试的条数', untested: '没有测试的条数', where: '在哪', problem: '怎么对不上', kind: '种类', case: '用例名', rule: '标的规则编号',
  unreadable: '读不出用例的那句',
};
// 带 data-k 的那一格里的链接；没有链接就没有这一项。
const linkOf = (node, key) => { const c = findAll(node, (n) => n.attrs['data-k'] === key), a = c.flatMap((x) => (isA(x) ? [x] : findAll(x, isA))); return a.length ? a.map((x) => x.attrs.href ?? '').join('、') : undefined; };
const joined = (xs) => xs.map(shown).join(' | '); // 同一个 data-k 出现几处的，sectionRows 用「 | 」按先后连起来
const runOf = (l) => (l.run == null ? UNSAID : shown(l.run));
const sumCases = (files) => files.reduce((s, f) => s + (f.cases?.length ?? 0), 0);
const rows = (tree, name, what, fields, want, add, o = {}) => rowsOf(tree, name, what, fields, want, add, { ...o, label: LABEL });

// 段里不在行里的格子（开头报数、「怎么跑」那一句、分层一览的表头、层页的标题）：段恰有一处，want 里每一项显示的字相同——值是 undefined 的
// 那一项页面上不该有；不多出别的 data-k。行里的格子（data-row 下面的）归 rows 比，这里不看。
function cells(tree, name, what, want, add) {
  const secs = findAll(tree, (n) => n.attrs['data-section'] === name);
  if (secs.length !== 1) { add(`${what}（data-section="${name}"）${secs.length ? `出现了 ${secs.length} 处` : '不见了'}`); return; }
  const got = new Map();
  const walk = (node) => {
    for (const c of node.children || []) {
      if (!c.tag || c.attrs['data-row'] !== undefined) continue;
      const k = c.attrs['data-k'];
      if (k !== undefined) got.set(k, got.has(k) ? `${got.get(k)} | ${textOf(c)}` : textOf(c));
      walk(c);
    }
  };
  walk(secs[0]);
  for (const [f, x] of Object.entries(want)) { const g = got.get(f) ?? NO_CELL, w = x ?? NO_CELL; if (g !== w) add(`${what}里${LABEL[f]}（data-k="${f}"）：${differ(g, w)}`); }
  const odd = [...got.keys()].filter((f) => !Object.hasOwn(want, f)).sort(cmp);
  if (odd.length) add(`${what}里有没列进核对的格子：${odd.map((f) => `data-k="${f}"`).join('、')}`);
}

// 需求编号该链到哪（D 节第 4 段）：spec/ 下各章页里 data-anchor 是 req:<编号>（隐去之后）的那一块——锚点重了的接 ~2，不接的只有头一次出现的那一块。
function reqPlaces(rd, t) {
  const want = new Map(t.byReq.map((q) => [red(`req:${q.id}`), q.id])), out = new Map();
  if (!want.size) return out;
  for (const rel of rd.html.filter((r) => SPEC_PAGE.test(r)).sort(cmp)) {
    for (const n of findAll(rd.tree(rel), (x) => x.attrs['data-block'] !== undefined && want.has(x.attrs['data-anchor']))) {
      const id = want.get(n.attrs['data-anchor']);
      if (!out.has(id)) out.set(id, `../${rel}#${n.attrs.id ?? ''}`);
    }
  }
  return out;
}

// 测试设计首页（D 节第 1、3～6 段；导读由调用方比）。
function indexFacts(tree, facts, places, add) {
  const t = facts.tests;
  cells(tree, 'tally', '开头报数的那一句', { files: String(t.files.length), layers: String(t.layers.length), cases: String(sumCases(t.files)), unread: String(t.files.filter((f) => f.cases === null).length) }, add);
  cells(tree, 'layers', '分层一览的表头', { judged: JUDGED[head(t)], byDir: byDir(t) ? BY_DIR : undefined }, add);
  rows(tree, 'layers', '分层一览', ['layer', 'title', 'link', 'files', 'cases', 'unread', 'run', 'judged'], t.layers.map((l) => ({
    key: red(l.id), at: `层「${red(l.id)}」`,
    k: opt({ layer: shown(l.id), title: shown(l.title), link: `layer-${l.id}.html`, files: String(l.files), cases: String(l.cases), unread: l.unread ? String(l.unread) : undefined,
      run: runOf(l), judged: JUDGED[l.status] }),
  })), add, { read: (r) => opt({ ...r.k, link: linkOf(r.node, 'title') }) });
  rows(tree, 'reqs', '需求表', ['req', 'link', 'count', 'file', 'none'], t.byReq.map((q) => ({
    key: red(q.id), at: `需求「${red(q.id)}」`,
    k: opt({ req: shown(q.id), link: places.get(q.id), count: q.files.length ? String(q.files.length) : undefined, file: q.files.length ? joined(q.files) : undefined, none: q.files.length ? undefined : NONE }),
  })), add, { read: (r) => opt({ ...r.k, link: linkOf(r.node, 'req') }) });
  const idx = new Map(facts.designDocs.map((d, i) => [d.file, i]));
  rows(tree, 'designs', '规则表', ['key', 'link', 'rules', 'tested', 'untested'], t.byDesign.map((d) => ({
    key: red(d.file), at: `设计详述「${red(d.file)}」`,
    k: opt({ key: shown(d.file), link: idx.has(d.file) ? rulesHref(idx.get(d.file)) : undefined, rules: String(d.rules), tested: String(d.tested), untested: String(d.untested) }),
  })), add, { expect: t.byDesign.length ? 1 : 0, read: (r) => opt({ ...r.k, link: hrefs(r.node) || undefined }) });
  rows(tree, 'unlayered', '没归到任何一层的测试文件', ['key'], t.unlayered.map((f) => ({ key: red(f), at: `「${red(f)}」`, k: { key: shown(f) } })), add, { expect: t.unlayered.length ? 1 : 0 });
  rows(tree, 'problems', '分层对不上的', ['where', 'problem'], t.problems.map((p, i) => ({ key: red(p.where), at: `第 ${i + 1} 条（${red(p.where)}）`, k: { where: shown(p.where), problem: shown(p.problem) } })),
    add, { expect: t.problems.length ? 1 : 0 });
}

// 一层的页（D 节「每层一页」）：标题、开头报数、「怎么跑」与出处标记、这一层的文件每个一行。
function layerFacts(tree, t, l, add) {
  cells(tree, 'title', '层页的标题', { title: shown(l.title) }, add);
  cells(tree, 'tally', '开头报数的那一句', { layer: shown(l.id), files: String(l.files), cases: String(l.cases), unread: String(l.unread) }, add);
  cells(tree, 'run', '「怎么跑」那一句', { run: runOf(l), judged: JUDGED[l.status] }, add);
  const files = t.files.filter((f) => f.layer === l.id);
  rows(tree, 'files', '测试文件', ['key', 'kind', 'count', 'case', 'unreadable', 'rule', 'req'], files.map((f) => ({
    key: red(f.file), at: `「${red(f.file)}」`,
    k: opt({ key: shown(f.file), kind: f.kind, count: f.cases ? String(f.cases.length) : undefined, case: f.cases?.length ? joined(f.cases.map((c) => c.name)) : undefined,
      unreadable: f.cases ? undefined : unread(f), rule: f.rules.length ? joined(f.rules) : undefined, req: f.reqs.length ? joined(f.reqs) : undefined }),
  })), add);
}

// rd：核对器的目录读取器；facts：入口重新取的文档模型（带说明）；label：给人看的位置前缀。
// 交回 problems 与摘要要的两个数（测试文件几个、读得出的用例几条）；没有测试设计这一份的项目 summary 为 null。
export function testFacts(rd, facts, label) {
  const t = facts.tests, problems = [];
  if (!t) return { problems, summary: null };
  const pageOf = (rel, kind, run) => {
    const where = `${label}${rel}`;
    if (!rd.html.includes(rel)) { problems.push({ kind, where, detail: '这一页不在：测试设计这一份的页面没出全，或者被删了' }); return; }
    run(rd.tree(rel), (detail) => problems.push({ kind, where, detail }));
  };
  pageOf(HOME, 'test-index', (tree, add) => {
    indexFacts(tree, facts, reqPlaces(rd, t), add);
    noteRegions(tree, ['doc:test'], facts.notes || {}, (kind, a, detail) => problems.push({ kind, where: `${label}${HOME} · ${a}`, detail }));
  });
  const want = new Set(t.layers.map((l) => layerPage(l.id)));
  for (const l of t.layers) pageOf(layerPage(l.id), 'test-layer', (tree, add) => layerFacts(tree, t, l, add));
  for (const rel of rd.html) if (LAYER_PAGE.test(rel) && !want.has(rel)) problems.push({ kind: 'test-layer', where: `${label}${rel}`, detail: '这一页对不上任何一个现行的层：层改了 id 或删了没重出，或者是别处放进来的' });
  return { problems, summary: { files: t.files.length, cases: sumCases(t.files) } };
}

export const testLine = (s) => (s ? `；测试设计 ${s.files} 个文件、${s.cases} 条用例` : '');
