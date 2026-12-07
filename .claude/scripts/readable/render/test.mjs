// test.mjs —— 测试设计这一份的页面：首页 test/index.html 在这里，每层一页 test/layer-<id>.html 在 test-layer.mjs
// （第五期测试契约 docs/readable-spec/phase5-test-contract.md D 节；规格 REQ-DOC-008）。
// 为什么有它：接手团队里有 3 个测试，要一眼看出这套测试分几层、各怎么跑、每条需求与每条算法规则由哪些测试守着、哪些没有。
// 页面上的字取自事实（build --facts-json 的 tests）与项目判断（map.json 的 testLayers），AI 写的只有导读 doc:test；事实里没有的不推断——
// 需求表只照测试文件里出现的需求编号算，段首明说提到了不等于测了、没提编号的测试不在表里也不等于没测。
// 首页六段（D 节）：报数 → 导读 → 分层一览 → 需求由哪些测试守着 → 规则由哪些测试守着（有设计详述才出）→ 有才出的没归层的文件与分层对不上的。
// 读回标记同架构那一份（arch-kit.mjs）：各段 data-section、一行一条 data-row、要比的格子 data-k；data-row 里的路径与编号是隐去之后的。
// 分层一览的出处标记（表头那一个、每行「怎么跑」旁的）是 data-k="judged"，按目录分时那段明说里 A 节的原话是 data-k="byDir"（E 节）。
// 只在项目有测试文件时出（renderTest 自己判断，没有就交回 null）；只读文档模型（facts.tests、spec、designDocs、notes）、只出字符串。
// 取自来源的字——路径、用例名、命令、需求与规则编号、层名——过隐去（规则只有一份，在 ../sensitive.mjs），换掉的记下在哪，列在首页顶上（同算法设计首页）。
// 测试注入点（E 节末尾）：READABLE_FAIL_AT=test-layer-drop 分层一览少出第一层那一行；test-req-flip 需求表里第一条有测试的需求写成「没有测试提到它」。
// 都该由落盘前的自检（check-test.mjs）拦下；没有测试设计这一份、或没有可下手的地方直接报错，不悄悄什么都不做。
import { esc, code, attrs, page, table, origin } from './layout.mjs';
import { CSS, judgedMark, TODO, row, section, none, fold, folded, redactions } from './arch-kit.mjs';
import { noteHtml, noteMark, noteState, STALE_TEXT } from './note.mjs';
import { blockIds, flat, specPlaces } from './spec-figures.mjs';
import { reqIdOf } from '../model-spec.mjs';
import { TEST, layerFile, layerPage, pathK, runCell, idCode } from './test-layer.mjs';
import { redact } from '../sensitive.mjs';

const HOME = 'test/index.html', MAP = 'docs/readable-src/map.json';
const REQ_TOP = 5; // D 节：提到一条需求的测试文件多于 5 个，其余收进可展开的区
const rulesHref = (i) => `../design/doc-${String(i + 1).padStart(2, '0')}/rules.html`; // 规则表的序号同算法设计那一份（design.mjs 的 docDir）
// D 节第 1 段：报数之后紧跟的那一句（固定的说明文字，核对不比它）——同一个项目 pytest 报 27 个、这里读出 24 条，口径本来不同，不说清楚接手的人会以为文档错了。
const COUNTED = '用例是照测试代码里的写法数的：一个 <code>def</code> 或一个 <code>it(</code> 算一条，参数化展开的、运行时才定的不算，与 pytest 这类运行器报的数可能不同。';
const HOW = '测试文件的认法同 design-trace：test、tests、spec、__tests__ 目录下的代码文件，或文件名带测试字样的（test_*.py、*.test.js、*.spec.ts 这类）。'
  + '读得出名字的写法：pytest 认 test 开头的函数（类里的写成「类名::方法名」），JS 认 it( 与 test(；shell 与别的语言读不出用例，只数文件。';
// 按目录分时表头上方那段明说（A 节、D 节第 3 段）：A 节那句原话带 data-k="byDir"，核对照它判断这段该不该出、出了字对不对（有 testLayers 时不该出）。
const BY_DIR = '这是<span data-k="byDir">按目录分的，还没有项目判断</span>：一个测试文件归它所在的测试目录（路径上最靠外的 test / tests / spec / __tests__ 那一级）；不在这类目录里的归它路径上的第一段目录，'
  + `直接放在项目根下的归「项目根」。层名是那个目录的路径，「怎么跑」都是「未写明」。要按单元、接口、端到端这样分、写明怎么跑，在 <code>${MAP}</code> 里写 <code>testLayers</code>。`;
const STALE_WHY = '写完之后层的清单（层的 id、标题、怎么跑）变了，这段导读可能已经过期'; // C 节：指纹只算层的清单

// 页面用的副本：凡取自来源的字过隐去，换掉的记下在哪、几处——处数按来源里的一处一处记（一个字段一处，契约 D 节，同算法设计）：同一个路径
// 在文件清单、需求表、没归层的那段各显示一次只记 1 处（counted 挡掉再显示的），同一个文件里两条同名的用例各记 1 处；同一处的同一项并成一行。
// memo 只缓存隐去的结果（同一串字只隐去一次），不挡计数。传进来的事实不动。
function view(facts) {
  const seen = new Map(), memo = new Map(), counted = new Set();
  const r = (s, where, what) => {
    const o = memo.get(s) ?? memo.set(s, redact(s)).get(s);
    if (o.hits) {
      const k = `${where}\0${what}`, h = seen.get(k);
      if (h) h.n += o.hits; else seen.set(k, { where: redact(where).text, what, n: o.hits });
    }
    return o.text;
  };
  const P = (p) => (counted.has(p) ? memo.get(p).text : (counted.add(p), r(p, p, '路径'))), t = facts.tests, n = facts.notes?.['doc:test'];
  return {
    files: t.files.map((f) => ({ file: P(f.file), layer: f.layer, kind: f.kind, cases: f.cases && f.cases.map((c) => r(c.name, f.file, '用例名')),
      rules: f.rules.map((x) => r(x, f.file, '规则编号')), reqs: f.reqs.map((x) => r(x, f.file, '需求编号')) })),
    layers: t.layers.map((l) => ({ ...l, title: r(l.title, l.status === 'default' ? l.title : MAP, '层的标题'), run: l.run == null ? null : r(l.run, MAP, '层的「怎么跑」') })),
    reqs: t.byReq.map((q) => ({ raw: q.id, id: r(q.id, facts.spec?.file ?? '需求规格', '需求编号'), files: q.files.map(P) })),
    designs: t.byDesign.map((d) => ({ ...d, raw: d.file, file: P(d.file), name: r(flat(d.name), d.file, '设计详述的标题') })),
    unlayered: t.unlayered.map(P),
    problems: t.problems.map((p) => ({ where: r(p.where, MAP, '分层对不上的位置'), problem: r(p.problem, MAP, '分层对不上的说明') })),
    note: n && { ...n, text: r(n.text, '说明 doc:test', '说明的正文') },
    hits: [...seen.values()],
  };
}

// 需求编号链到需求规格章页上那一块（D 节第 4 段）：块与章页的对应取 spec-figures.mjs 的 specPlaces（哪一块在哪一章取自 renderSpec 交回的 perPage，
// 块的 id 同 renderSpec 的算法）——需求关联那一份也取它，口径只有一个。同一个编号出现几次的（锚点接 ~2），链到头一次出现的那一块。
// 交回「编号（原文）→ 相对 docs/readable/ 的地址」。
function reqPlaces(spec, perPage) {
  const out = new Map(), at = specPlaces(spec, perPage);
  for (const b of spec?.blocks ?? []) {
    const id = reqIdOf(b.anchor);
    if (id !== null && !out.has(id) && at.has(b.anchor)) out.set(id, at.get(b.anchor));
  }
  return out;
}
// 需求表每一行的 id（第五期需求关联契约 D 节，只在有需求关联这一份时带）：照需求规格那一份的 blockIds 在隐去过的编号上起——形如 REQ-… 的就是编号本身，
// 别的取「a- 加锚点指纹的前 8 位」，重了的接 -2。ids 是隐去之后的编号、照表里的先后，交回「下标 → id」；需求关联那一页（req-links.mjs）照同一个函数算出链过来的地址。
export const reqRowIds = (ids) => blockIds(ids.map((id, n) => ({ anchor: `req:${id}`, n })));

// 导读（C 节）：同架构首页的说明区，过期的照显、上面加横条，横条后半句说为什么过期。
function docNote(n) {
  const body = !n ? '<p class="muted">还没有导读。先看下面的分层一览，再点进各层。</p>'
    : `${noteState(n) === 'stale' ? `<div class="notice" role="note"><p>${STALE_TEXT}（${STALE_WHY}）</p></div>\n` : ''}<div class="note" data-k="note">\n${noteHtml(n.text)}\n</div>`;
  return `<section${attrs({ 'data-note': 'doc:test', 'data-state': noteState(n) })}>\n<h2>导读 ${n ? noteMark(n) : TODO}</h2>\n${body}\n</section>`;
}

// 分层一览（D 节第 3 段）：表头的出处标记——按目录分的标按目录分，层层都已确认的标已确认，别的标提议——与每行「怎么跑」旁的那个，
// 都带 data-k="judged"（表头那一个在行外），核对从页面读回与事实比（E 节）。
function layerSection(v, drop) {
  const byDir = v.layers.some((l) => l.status === 'default');
  const mark = judgedMark(byDir ? 'default' : v.layers.length && v.layers.every((l) => l.status === 'confirmed') ? 'confirmed' : 'proposed');
  const rows = (drop ? v.layers.slice(1) : v.layers).map((l) => row(l.id, [
    `<a href="${esc(layerFile(l.id))}" data-k="title">${esc(l.title)}</a><br><code data-k="layer">${esc(l.id)}</code>`,
    { attrs: { 'data-k': 'files' }, html: String(l.files) },
    `<span data-k="cases">${l.cases}</span> 条${l.unread ? `<br><span class="muted">读不出用例的文件 <span data-k="unread">${l.unread}</span> 个</span>` : ''}`,
    runCell(l),
  ]));
  const lead = byDir ? BY_DIR : `层怎么分、各怎么跑是项目判断（<code>${MAP}</code> 的 <code>testLayers</code>），照那里的先后排；「怎么跑」一栏是那里写的一行命令的原文，没写的是「未写明」。点层名看这一层的文件与用例。`;
  return section('layers', `<h2>分层一览（${v.layers.length} 层） <span data-k="judged">${mark}</span></h2>\n<p class="muted">${lead}</p>\n`
    + (v.layers.length ? table(['层', '文件', '用例', '怎么跑'], rows, ['26%', '72px', '180px', null]) : none('一层都没有：项目判断里写的层都没用上，见本页末尾「分层对不上的」')));
}

function fileList(paths) {
  const ul = (xs) => `<ul class="pairs">${xs.map((p) => `<li>${pathK('file', p)}</li>`).join('\n')}</ul>`, rest = paths.slice(REQ_TOP);
  return `<span data-k="count">${paths.length}</span> 个${ul(paths.slice(0, REQ_TOP))}${rest.length ? `\n${folded(`还有 ${rest.length} 个`, ul(rest))}` : ''}`;
}

// rowIds：有需求关联这一份时每一行多带一个 id（第五期需求关联契约 D 节），给那一页「怎么验」一格链过来；没有这一份的一个字节不多。
function reqSection(v, places, flip, rowIds) {
  const head = '<h2>需求由哪些测试守着</h2>';
  if (!v.reqs.length) return section('reqs', `${head}\n<p>需求规格里没有带编号的条目，连不上。</p>`);
  const flipAt = flip ? v.reqs.findIndex((q) => q.files.length) : -1;
  const rows = v.reqs.map((q, i) => row(q.id, [
    { attrs: { 'data-k': 'req' }, html: places.has(q.raw) ? `<a href="${esc(`../${places.get(q.raw)}`)}">${idCode(q.id)}</a>` : idCode(q.id) },
    q.files.length && i !== flipAt ? fileList(q.files) : '<span class="muted" data-k="none">没有测试提到它</span>',
  ]));
  if (rowIds) { const ids = reqRowIds(v.reqs.map((q) => q.id)); rows.forEach((r, i) => { r.attrs.id = ids.get(i); }); }
  return section('reqs', `${head}\n<p>这是照测试文件里出现的需求编号算的：提到了不等于测了（注释里写着「还没测」也算提到），没提编号的测试不在这张表里，也不等于没测。</p>\n<p class="muted">点编号到需求规格里那一条。</p>\n`
    + table(['需求', '提到它的测试文件'], rows, ['180px', null]));
}

function designSection(v, designDocs) {
  const idx = new Map(designDocs.map((d, i) => [d.file, i]));
  const rows = v.designs.map((d) => {
    if (!idx.has(d.raw)) throw new Error(`测试设计的规则表：设计详述 ${d.file} 不在算法设计那一份的事实里`); // byDesign 取自 designDocs，对不上是模型的错
    return row(d.file, [`<a href="${esc(rulesHref(idx.get(d.raw)))}">${esc(d.name)}</a><br>${pathK('key', d.file)}`,
      { attrs: { 'data-k': 'rules' }, html: String(d.rules) }, { attrs: { 'data-k': 'tested' }, html: String(d.tested) }, { attrs: { 'data-k': 'untested' }, html: String(d.untested) }]);
  });
  return section('designs', `<h2>规则由哪些测试守着（设计详述 ${v.designs.length} 份）</h2>\n<p class="muted">数取自算法设计那一份：设计详述里的现行规则，测试文件里有一处标了它的编号就算有测试，与算法设计的页面上报的相同。点名字看这一份的规则表，哪条规则由哪个测试守着在那里。</p>\n`
    + table(['设计详述', '现行规则', '有测试的', '没有测试的'], rows, [null, '96px', '96px', '104px']));
}

function indexPage(v, o) {
  const n = (key, val) => `<span data-k="${key}">${val}</span>`;
  const cases = v.files.reduce((s, f) => s + (f.cases?.length ?? 0), 0), unread = v.files.filter((f) => f.cases === null).length;
  const body = [
    redactions(v.hits),
    `<h1>${TEST}</h1>`,
    `<p class="lead" data-section="tally">测试文件 ${n('files', v.files.length)} 个、分 ${n('layers', v.layers.length)} 层、读得出的用例 ${n('cases', cases)} 条、读不出用例的文件 ${n('unread', unread)} 个。${origin('fact')}</p>`,
    `<p class="muted">${COUNTED}</p>`,
    `<p class="muted">${HOW}</p>`,
    docNote(v.note),
    layerSection(v, o.drop),
    reqSection(v, o.places, o.flip, o.rowIds),
    ...(v.designs.length ? [designSection(v, o.designDocs)] : []),
    ...(v.unlayered.length ? [section('unlayered', `<h2>没归到任何一层的测试文件（${v.unlayered.length} 个）</h2>\n<p class="muted">项目判断里的分层（<code>testLayers</code>）哪一层的 paths 都没匹配到它们，所以不在任何一层的页上；要归层，改 <code>${MAP}</code>。</p>\n`
      + fold(['测试文件'], v.unlayered.map((p) => row(p, [pathK('key', p)])), null, '个'))] : []),
    ...(v.problems.length ? [section('problems', `<h2>分层对不上的（${v.problems.length} 条）</h2>\n<p class="muted"><code>${MAP}</code> 里 <code>testLayers</code> 写得对不上的地方，照实列出；改好之前，页面照上面的分法出。</p>\n`
      + table(['在哪', '怎么对不上'], v.problems.map((p) => row(p.where, [{ attrs: { 'data-k': 'where' }, html: code(p.where) }, { attrs: { 'data-k': 'problem' }, html: esc(p.problem) }])), ['220px', null]))] : []),
  ].filter(Boolean).join('\n');
  return { path: HOME, html: page({ title: [TEST, o.title].join(' · '), depth: 1, crumbs: [['文档首页', 'index.html'], [TEST]], body, css: CSS }) };
}

// 注入点设的是不是这一份的、有没有可下手的地方（见文件头）；不是这一份的交回 null。
function injection(facts) {
  const at = process.env.READABLE_FAIL_AT;
  if (!['test-layer-drop', 'test-req-flip'].includes(at)) return null;
  if (!facts.tests) throw new Error(`READABLE_FAIL_AT=${at}：这个项目没有测试设计这一份（一个测试文件都没有），注入点没有可下手的地方`);
  if (at === 'test-layer-drop' && !facts.tests.layers.length) throw new Error(`READABLE_FAIL_AT=${at}：分层一览里一层都没有，没有可少出的那一行`);
  if (at === 'test-req-flip' && !facts.tests.byReq.some((q) => q.files.length)) throw new Error(`READABLE_FAIL_AT=${at}：需求表里没有一条有测试提到的需求，没有可写反的那一行`);
  return at;
}

// 入口：模型 → 测试设计这一份的全部页面（项目没有测试文件时交回 null），外加总首页上那一条目录项；title 是配置的标题（这里过隐去，同算法设计）。
// specPages：需求规格那一份 renderSpec 交回的 stats.perPage（没配需求规格的给空数组），需求编号的链接靠它找到在哪一章。
// rowIds：项目有需求关联这一份时入口给 true，需求表每一行多带一个 id（见 reqSection）；不给的页面与加它之前逐字节相同。
export function renderTest(facts, { title, specPages = [], rowIds = false }) {
  const inj = injection(facts);
  if (!facts.tests) return null;
  const shown = redact(title).text, v = view(facts);
  const home = indexPage(v, { title: shown, places: reqPlaces(facts.spec, specPages), designDocs: facts.designDocs, drop: inj === 'test-layer-drop', flip: inj === 'test-req-flip', rowIds });
  const layers = v.layers.map((l) => layerPage(v, l, shown)), cases = v.files.reduce((s, f) => s + (f.cases?.length ?? 0), 0);
  return {
    entry: { href: HOME, label: TEST, summary: `测试文件 ${v.files.length} 个、分 ${v.layers.length} 层、读得出的用例 ${cases} 条` },
    files: [home, ...layers],
    stats: { pages: 1 + layers.length, layers: layers.length, hidden: v.hits.reduce((s, h) => s + h.n, 0) },
  };
}
