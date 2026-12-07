// req-links.mjs —— 需求关联这一份的页面 links/index.html，与架构模块页上「实现的需求：」那一行要的数
// （第五期需求关联契约 docs/readable-spec/phase5-links-contract.md D 节；需求 REQ-DOC-005 的后一半；架构稿 ADR-4）。
// 为什么有它：接手的人从一条需求出发，要一眼得到谁实现它、数据存哪、怎么验；连不上的明示「未关联」，不留空白。关联错了比没有更糟，
// 所以每条关联写明档位——人已确认的有人看过，AI 提议的还没人看，待复核是需求改过、或挂上去时没记下那一块的指纹，关联还没重看——读者知道该信几分。
// 页面上的字取自事实（build --facts-json 的 links，与架构、测试设计、需求规格各自的事实），不推断。依次：报数 → 一张表（一条需求一行）→ 有才出的对不上的。
// 读回标记同测试设计那一份（arch-kit.mjs）：各段 data-section、一行一条 data-row（隐去之后的需求锚点）、要比的格子 data-k；核对在 ../check-links.mjs。
// 取自来源的字——锚点、标签、依据、模块的标题与 id、表名、对不上的位置与说明——过隐去（规则只有一份，在 ../sensitive.mjs），换掉的记下在哪、几处，列在页面顶上（同数据库设计）。
// 分两步：linksView 出隐去过的视图与各行的 id，入口在出架构之前调（模块页那一行要它）；renderLinks 等需求规格出完（要它的分章）再出这一页。
// 测试注入点（E 节末尾）：READABLE_FAIL_AT=link-flip 表里第一条有关联的需求写成「未关联」；link-module-drop 第一个有关联的模块页上「实现的需求」少列一条。
// 都该由落盘前的自检（check-links.mjs）拦下；没有需求关联这一份、或一条有关联的都没有时直接报错，不悄悄什么都不做。
import { esc, code, page, table } from './layout.mjs';
import { CSS, k, row, section, none, folded, redactions, modFile } from './arch-kit.mjs';
import { blockIds, specPlaces } from './spec-figures.mjs';
import { reqRowIds } from './test.mjs';
import { tableFile } from './db-table.mjs';
import { redact } from '../sensitive.mjs';
import { reqIdOf } from '../model-spec.mjs';

const HOME = 'links/index.html', MAP = 'docs/readable-src/map.json', LINKS = '需求关联';
const TABLE_TOP = 5; // D 节：数据存哪多于 5 张，其余收进可展开的区
const STATE = { confirmed: '人已确认', proposed: 'AI 提议', review: '待复核', unlinked: '未关联' };
// 档位：现行的照 status 写人已确认或 AI 提议，待复核、未关联照 state 写（同 build 报数那一行的数法）。
const stateOf = (x) => (x.state === 'current' ? STATE[x.status] : STATE[x.state]);
const TRUST = '档位说明这条关联该信几分：人已确认的有人看过；AI 提议的还没人看；待复核是需求改过、或挂上去时没记下那一块的指纹，关联还没重看。';
const HOW = `实现它的模块是项目判断（<code>${MAP}</code> 的 <code>reqLinks</code>），机械推不出；数据存哪是这些模块的代码里读写的表；`
  + '怎么验是照测试文件里出现的需求编号算的，提到了不等于测了，与有没有关联无关。点需求到需求规格里那一条，点模块到模块页，点表名到表页，点「怎么验」到测试设计需求表那一行。';

// 报数那一句（D 节第 1 段）：同 build 报数那一行去掉开头的「需求关联：」；n 给每个数套上读回标记（总首页的摘要不套）。
function tallyText(v, n = (_, x) => x) {
  const cnt = (f) => v.items.filter(f).length, cur = (s) => cnt((x) => x.state === 'current' && x.status === s);
  return `要列的需求 ${n('items', v.items.length)} 条（带编号 ${n('numbered', cnt((x) => x.numbered))} 条）；人已确认 ${n('confirmed', cur('confirmed'))} 条、AI 提议 ${n('proposed', cur('proposed'))} 条`
    + `、待复核 ${n('review', cnt((x) => x.state === 'review'))} 条、未关联 ${n('unlinked', cnt((x) => x.state === 'unlinked'))} 条；对不上的 ${n('problems', v.problems.length)} 条`;
}

// 页面用的副本：凡取自来源的字过隐去，换掉的记下在哪、几处——处数按来源里的一处一处记（同测试设计，契约 D 节）：r 的 place 是来源里的那一处——
// 需求的锚点与标签按需求的锚点，依据按那条关联（一条需求至多用上一条，同样按需求的锚点），模块的 id 与标题按模块 id，表名按表，
// 对不上的按它在 problems 里的序号。同一个模块挂了几条需求、同一张表在几行里显示，都只记 1 处（counted 挡掉再显示的）；
// 两块需求的头一句一字不差、两条依据一字不差，是来源里的几处，各记——不按字去重（5.5 审查补清：按字去重，一字不差的两处只记了 1 处）。
// 同一处的同一项并成一行（同测试设计）。memo 只缓存隐去的结果，不挡计数。传进来的事实不动。
function view(facts) {
  const seen = new Map(), memo = new Map(), counted = new Set();
  const r = (s, where, what, place) => {
    const o = memo.get(s) ?? memo.set(s, redact(s)).get(s), c = `${what}\0${place}`;
    if (o.hits && !counted.has(c)) {
      counted.add(c);
      const key = `${where}\0${what}`, h = seen.get(key);
      if (h) h.n += o.hits; else seen.set(key, { where: redact(where).text, what, n: o.hits });
    }
    return o.text;
  };
  const src = facts.spec.file ?? '需求规格', mods = new Map(facts.arch.modules.map((m) => [m.id, m])), hasPage = new Set(facts.tables.map((t) => t.name));
  const at = (id) => (facts.arch.source === 'map' ? MAP : id); // 按目录分的模块，标题与 id 取自目录本身
  // 怎么验链到测试设计需求表那一行：行的 id 照测试设计那一份的起法（test.mjs 的 reqRowIds），在隐去过的编号上算，不另起一套。
  const byReq = facts.tests?.byReq ?? [], tIds = reqRowIds(byReq.map((q) => redact(q.id).text)), tRow = new Map(byReq.map((q, i) => [q.id, tIds.get(i)]));
  const items = facts.links.items.map((x) => {
    const id = reqIdOf(x.req);
    return {
      req: x.req, state: x.state, status: x.status, numbered: id !== null, tests: x.tests,
      key: r(x.req, src, '需求的锚点', x.req), label: r(x.label, src, '需求的标签', x.req), basis: x.basis == null ? null : r(x.basis, MAP, '关联的依据', x.req),
      mods: x.modules.map((m) => ({ id: m, shown: r(m, at(m), '模块 id', m), title: r(mods.get(m).title, at(m), '模块的标题', m) })),
      tabs: x.tables.map((t) => ({ name: r(t, '建表定义', '表名', t), href: hasPage.has(t) ? `../db/${tableFile(t)}` : null })),
      test: id !== null && x.tests && tRow.has(id) ? `../test/index.html#${tRow.get(id)}` : null,
    };
  });
  // 每一行一个页内唯一的 id（D 节第 2 段），模块页那一行链过来用：照需求规格那一份的 blockIds 在隐去过的锚点上起，两次生成相同。
  const ids = blockIds(items.map((x, n) => ({ anchor: x.key, n })));
  items.forEach((x, i) => { x.id = ids.get(i); });
  return { items, problems: facts.links.problems.map((p, i) => ({ where: r(p.where, MAP, '对不上的位置', i), problem: r(p.problem, MAP, '对不上的说明', i) })), hits: [...seen.values()] };
}

// 注入点设的是不是这一份的、有没有可下手的地方（见文件头）；不是这一份的交回 null。
function injection(facts) {
  const at = process.env.READABLE_FAIL_AT;
  if (!['link-flip', 'link-module-drop'].includes(at)) return null;
  if (!facts.links) throw new Error(`READABLE_FAIL_AT=${at}：这个项目没有需求关联这一份，注入点没有可下手的地方`);
  if (!facts.links.items.some((x) => x.state !== 'unlinked')) throw new Error(`READABLE_FAIL_AT=${at}：需求关联里一条有关联的需求都没有，注入点没有可下手的地方`);
  return at;
}

// 数据存哪（D 节第 2 段）：这些模块写或读的表，表名链到数据库设计里那张表的页面（视图等不在建表定义里的没有表页，只写名字）；
// 多于 5 张的其余收进可展开的区（打印时另备一份），一张都没有的写「没有读写的表」。
function tablesCell(x) {
  if (!x.tabs.length) return '<span class="muted" data-k="noTable">没有读写的表</span>';
  const li = (t) => `<li>${t.href ? `<a href="${esc(t.href)}" data-k="table">${code(t.name)}</a>` : `<code data-k="table">${esc(t.name)}</code>`}</li>`;
  const ul = (xs) => `<ul class="pairs">${xs.map(li).join('\n')}</ul>`, rest = x.tabs.slice(TABLE_TOP);
  return `<span data-k="tableCount">${x.tabs.length}</span> 张${ul(x.tabs.slice(0, TABLE_TOP))}${rest.length ? `\n${folded(`还有 ${rest.length} 张`, ul(rest))}` : ''}`;
}

// 怎么验（D 节第 2 段）：照测试文件里的编号机械算的，与有没有关联无关——未关联的那一行照出。有测试提到的链到测试设计需求表那一行。
function verifyCell(x) {
  const text = !x.numbered ? '—' : x.tests === null ? '没有测试设计' : !x.tests ? '没有测试提到它' : `测试设计里 ${x.tests} 个测试文件提到它`;
  return k('verify', x.test ? `<a href="${esc(x.test)}">${esc(text)}</a>` : esc(text));
}

// 一条需求一行（D 节第 2 段）：data-row 是隐去之后的锚点，id 给模块页那一行链过来；需求链到人读版需求规格里那一块（places 给的地址）。
// 未关联的（或 link-flip 写反的那一行）模块、档位、依据、数据存哪四格并成一格写「未关联」，需求与怎么验照出。
function reqRow(x, places, flip) {
  const href = places.get(x.req), lab = x.numbered ? code(x.label) : esc(x.label);
  const req = k('req', href ? `<a href="../${esc(href)}">${lab}</a>` : lab);
  const cells = x.state === 'unlinked' || flip
    ? [req, { attrs: { colspan: '4', class: 'muted', 'data-k': 'state' }, html: STATE.unlinked }, verifyCell(x)]
    : [req, x.mods.map((m) => `<span data-k="module"><a href="../arch/${esc(modFile(m.id))}">${esc(m.title)}</a> ${code(m.shown)}</span>`).join('<br>'),
      k('state', stateOf(x)), k('basis', esc(x.basis)), tablesCell(x), verifyCell(x)];
  return { attrs: { 'data-row': x.key, id: x.id }, cells };
}

function indexPage(v, o) {
  const n = (key, x) => `<span data-k="${key}">${x}</span>`, flipAt = o.flip ? v.items.findIndex((x) => x.state !== 'unlinked') : -1;
  const rows = v.items.map((x, i) => reqRow(x, o.places, i === flipAt));
  const body = [
    redactions(v.hits),
    `<h1>${LINKS}</h1>`,
    `<p class="lead" data-section="tally">${tallyText(v, n)}</p>`,
    section('reqs', `<h2>从需求出发：谁实现它、数据存哪、怎么验</h2>\n<p>${TRUST}</p>\n<p class="muted">${HOW}</p>\n`
      + (rows.length ? table(['需求', '实现它的模块', '档位', '依据', '数据存哪', '怎么验'], rows, ['17%', '18%', '84px', null, '18%', '15%'])
        : none('没有要列的需求：需求规格里没有带编号的条目，reqLinks 里也没有一条用上了的。'))),
    ...(v.problems.length ? [section('problems', `<h2>对不上的（${v.problems.length} 条）</h2>\n<p class="muted"><code>${MAP}</code> 里 <code>reqLinks</code> 写得对不上的地方，照实列出；这几条没有用上，上面的表照用上了的出。`
      + '其中指向不存在的需求或模块的，核对（check）另报 link-dangling，要有人改好或删掉。</p>\n'
      + table(['在哪', '怎么对不上'], v.problems.map((p) => row(p.where, [k('where', code(p.where)), k('problem', esc(p.problem))])), ['220px', null]))] : []),
  ].filter(Boolean).join('\n');
  return { path: HOME, html: page({ title: [LINKS, o.title].join(' · '), depth: 1, crumbs: [['文档首页', 'index.html'], [LINKS]], body, css: CSS }) };
}

// 第一步（见文件头）：没有需求关联这一份时交回 null；注入点设的是这一份的而没有可下手的地方，在这里报错（出架构之前就报）。
// ofModule：模块 id → 挂了它的需求（照需求规格里的先后），每条 { key, label, state, href }——模块页那一行（render/arch-module.mjs 的 reqLine）用，
// href 相对 docs/readable/；link-module-drop 让第一个有关联的模块少列一条。
export function linksView(facts) {
  const inj = injection(facts);
  if (!facts.links) return null;
  const v = view(facts);
  const of = (id) => v.items.filter((x) => x.mods.some((m) => m.id === id)).map((x) => ({ key: x.key, label: x.label, state: stateOf(x), href: `${HOME}#${x.id}` }));
  const drop = inj === 'link-module-drop' ? facts.arch.modules.find((m) => of(m.id).length).id : undefined;
  return { ...v, inj, ofModule: (id) => (id === drop ? of(id).slice(1) : of(id)) };
}

// 第二步：出 links/index.html，外加总首页上那一条目录项（摘要同报数那一句）；title 是配置的标题（这里过隐去，同测试设计）。
// spec、specPages：需求规格的事实与 renderSpec 交回的 stats.perPage，需求链到章页上那一块的地址取自 spec-figures.mjs 的 specPlaces（同测试设计那一份）。
export function renderLinks(v, { title, spec, specPages = [] }) {
  const home = indexPage(v, { title: redact(title).text, places: specPlaces(spec, specPages), flip: v.inj === 'link-flip' });
  return { entry: { href: HOME, label: LINKS, summary: tallyText(v) }, files: [home], stats: { pages: 1, hidden: v.hits.reduce((s, h) => s + h.n, 0) } };
}
