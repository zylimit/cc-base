// design.mjs —— 算法设计这一份的页面：算法设计首页 design/index.html，每份设计详述照原文换排的页 design/doc-<两位序号>/，
// 规则表在 design-rules.mjs（第五期契约 docs/readable-spec/phase5-design-contract.md D 节；规格 REQ-DOC-003；架构稿 §8）。
// 为什么有它：接手的人说「AI 写的代码看不懂……没有算法设计」。规则只投影设计详述（docs/design/*.md）：页面上一个字不加、一个字不少，
// 没有 AI 写的说明；没有设计详述的模块照实写「规则未成文」，不拿从代码猜出的规则顶上，也不下「这是债务」的判断。
// 设计详述是现行的规则（不同于现有的架构文档那种旧文档），所以每页顶上的横条说的是「对不上时以它为准」。
// 分章、块、地址、图、隐去都是需求规格那一套（spec.mjs 的 renderSpec），照 arch-docs.mjs 的办法只换：放在哪、面包屑、横条、
// 块的锚点前面那一截 designdoc:<两位序号>/（设计详述里的条目也可能以 [REQ-…] 开头，不接就与别的几份撞名）。
// 首页四段（D 节第 1 条）：报数 → 设计详述一览 → 模块一览（有架构这一份才出）→ 有缺口才出的结构缺口与对不上的测试标签。
// 读回标记同架构那一份（arch-kit.mjs）：各段 data-section、一行一条 data-row、要比的格子 data-k；data-row 里的路径是隐去之后的（文件名里也可能带地址样子的字）。
// 只在项目有设计详述时出（renderDesign 自己判断，没有就交回 null）；只读文档模型（build --facts-json 的 designDocs、designOrphanTags、arch）、只出字符串。
// 取自来源的字过隐去（规则只有一份，在 ../sensitive.mjs），首页与规则表上换掉的记下在哪，列在首页顶上；章页的隐去由 renderSpec 管。
// 测试注入点（E 节末尾，都落在第一份上）：出页面的代码故意出错，落盘前的自检（check-design.mjs）该拦下，build 退出码 3、原有页面不动。
// READABLE_FAIL_AT=design-doc-render 第一条带字的列表项丢一个字（renderSpec 的 inject）；design-rule-drop 规则表少出第一条规则那一行
// （design-rules.mjs 的 drop）；design-module-flip 模块一览里第一个模块的「有 / 规则未成文」写反。没有可下手的地方直接报错，不悄悄什么都不做。
import { renderSpec } from './spec.mjs';
import { esc, code, at, page, table, origin } from './layout.mjs';
import { CSS, modFile, pathCode, k, row, section, redactions } from './arch-kit.mjs';
import { unplaced, rulesPage } from './design-rules.mjs';
import { redact } from '../sensitive.mjs';

export const DESIGN = '算法设计';
const HOME = 'design/index.html', CRUMB = [DESIGN, HOME];
const nn = (i) => String(i + 1).padStart(2, '0');
export const docDir = (i) => `design/doc-${nn(i)}`;
// 横条（D 节的原话）：不带 data-block，读回页面时不算任何一块的字。后面跟一句链到规则表（D 节「清单页上有一句链到规则表」；
// 横条是 renderSpec 留给这一份的唯一一处可写的地方，所以各章页顶上也有这一句）。
const banner = (rules) => (file) => `<div class="notice" role="note"><p>这是 ${code(file)} 的原文，是这个模块现行的规则；规则与代码对不上时以它为准去改代码，或先改它。</p>`
  + `<p>这一份的现行规则 ${rules} 条，列成了一张<a href="rules.html">规则表</a>；所有设计详述见<a href="../index.html">${DESIGN}首页</a>。</p></div>`;

// 模块「有」不等于它的规则都成文了（D 节）：模块一览与模块页上，每一份后面写这一句。
const within = (total, n) => `这个模块 ${total} 个文件里 ${n} 个在它的代码范围内`;
// 对不上的测试标签怎么对不上（D 节）：标的是已取代的编号；编号在被 ignore 排掉的那一份里（那一份里明明有，不能写「哪里都没有」）；真的哪里都没有。
const orphanWhy = (t) => (t.superseded ? '标的是已取代的编号' : t.excluded ? '这个编号在被 ignore 排除的那一份设计详述里' : '所有设计详述的现行规则与取代记录里都没有这个编号');

// 首页与规则表用的副本：凡取自来源的字过隐去，换掉的记下在哪；传进来的事实不动。
// 换掉的按来源里的一处一处记：两条规则的「常量」写了同一串字，页面上是两处「已隐去」，清单与报数也是两处。
function view(facts) {
  const hits = [];
  const r = (s, where, what) => {
    const o = redact(s);
    if (o.hits) hits.push({ where: redact(where).text, what, n: o.hits });
    return o.text;
  };
  const P = (p) => r(p, p, '路径');
  const rule = (d) => (x) => ({ ...x, id: r(x.id, d.file, '规则编号'), title: r(x.title, d.file, '规则的标题') });
  const docs = facts.designDocs.map((d) => ({
    file: P(d.file), raw: d.file,
    scope: d.scope.map((s) => r(s, d.file, '代码范围')),
    rules: d.rules.map(rule(d)).map((x) => ({ ...x, code: r(x.code, d.file, '规则的「代码」字段'), constants: r(x.constants, d.file, '规则的「常量」字段'),
      tests: x.tests.map((t) => ({ file: P(t.file), line: t.line })) })),
    superseded: d.superseded.map(rule(d)),
    gaps: d.gaps.map((g) => r(g, d.file, '结构缺口')),
  }));
  const orphans = facts.designOrphanTags.map((t) => ({ ...t, id: r(t.id, t.file, '测试标签的编号'), file: P(t.file) }));
  const modules = facts.arch.modules.map((m) => ({ id: m.id, title: r(m.title, 'docs/readable-src/map.json', '模块的标题'), total: m.files.length, designDocs: m.designDocs ?? [] }));
  return { docs, orphans, modules, hits };
}

function indexPage(v, title, flip) {
  const sum = (f) => v.docs.reduce((s, d) => s + f(d), 0), untested = (d) => d.rules.filter((x) => !x.tests.length).length;
  const n = (key, val) => `<span data-k="${key}">${val}</span>`;
  const docRows = v.docs.map((d) => row(d.file, [
    `<a href="${esc(d.href)}">${esc(d.name)}</a><br><a href="${esc(d.rulesHref)}">规则表</a>`, k('key', pathCode(d.file)), k('scope', d.scope.map(code).join('、')),
    k('rules', String(d.rules.length)), k('untested', String(untested(d))), k('superseded', String(d.superseded.length)),
  ]));
  const byFile = new Map(v.docs.map((d) => [d.raw, d]));
  const modRows = v.modules.map((m, i) => row(m.id, [
    `<a href="../arch/${modFile(m.id)}">${esc(m.title)}</a><br><code data-k="module">${esc(m.id)}</code>`,
    k('has', !m.designDocs.length === (flip && i === 0) ? '有' : '规则未成文'),
    k('docs', m.designDocs.map((x) => { const d = byFile.get(x.file); return `<a href="${esc(d.href)}">${esc(d.name)}</a> ${pathCode(d.file)}，${within(m.total, x.files)}`; }).join('<br>')),
  ]));
  const gaps = v.docs.flatMap((d) => d.gaps.map((g, i) => row(`${d.file} ${i + 1}`, [`<a href="${esc(d.href)}">${esc(d.name)}</a><br>${pathCode(d.file)}`, k('detail', esc(g))])));
  const orphans = v.orphans.map((t) => row(`${t.id} ${t.file}:${t.line}`, [k('id', code(t.id)), k('at', at(t.file, t.line)),
    k('superseded', orphanWhy(t))]));
  const body = [
    redactions(v.hits),
    `<h1>${DESIGN}</h1>`,
    `<p class="lead" data-section="tally">设计详述 ${n('docs', v.docs.length)} 份、现行规则 ${n('rules', sum((d) => d.rules.length))} 条，其中没有测试的 ${n('untested', sum(untested))} 条；已取代 ${n('superseded', sum((d) => d.superseded.length))} 条。${origin('fact')}</p>`,
    '<p class="muted">规则只取自设计详述（<code>docs/design/</code> 下的文档）：各份的原文照排，一个字不加、一个字不少，没有另写的说明。「没有测试」是说测试文件里没有一处标了这条规则的编号。</p>',
    section('docs', `<h2>设计详述一览（${v.docs.length} 份）</h2>\n<p class="muted">点文档名看原文（分章照排），点「规则表」看这一份的规则清单。代码范围是文首那一行的原样。</p>\n`
      + table(['设计详述', '来源的路径', '代码范围', '现行规则', '没有测试的', '已取代'], docRows, ['22%', '24%', null, '84px', '104px', '72px'])),
    ...(v.modules.length ? [section('modules', `<h2>模块一览（${v.modules.length} 个）</h2>\n<p class="muted">规则未成文的模块，它的判据只在代码里；要补，走设计详述的流程，不在这里写。一个模块只要有一个文件落在某份设计详述的代码范围里，就算「有」——「有」不等于它的规则都成文了，每一份后面写着这个模块有几个文件在它的代码范围内。</p>\n`
      + table(['模块', '设计详述', '哪几份'], modRows, ['30%', '132px', null]))] : []),
    ...(gaps.length ? [section('gaps', `<h2>结构缺口（${gaps.length} 条）</h2>\n<p class="muted">设计详述自己的结构对不上的地方，照实列出。</p>\n${table(['设计详述', '缺口'], gaps, ['34%', null])}`)] : []),
    ...(orphans.length ? [section('orphanTags', `<h2>对不上的测试标签（${orphans.length} 处）</h2>\n<p class="muted">测试里标了、而所有设计详述的现行规则里都没有的编号，照实列出。</p>\n${table(['标的编号', '在哪', '怎么对不上'], orphans, ['160px', '34%', null])}`)] : []),
  ].filter(Boolean).join('\n');
  return { path: HOME, html: page({ title: [DESIGN, title].join(' · '), depth: 1, crumbs: [['文档首页', 'index.html'], [DESIGN]], body, css: CSS }) };
}

// 注入点设的是不是这一份的、有没有可下手的地方（见文件头）；不是这一份的交回 null。
function injection(facts) {
  const at = process.env.READABLE_FAIL_AT;
  if (!['design-doc-render', 'design-rule-drop', 'design-module-flip'].includes(at)) return null;
  if (!facts.designDocs.length) throw new Error(`READABLE_FAIL_AT=${at}：这个项目没有算法设计这一份（docs/design/ 下没有设计详述），注入点没有可下手的地方`);
  if (at === 'design-module-flip' && !facts.arch.modules.length) throw new Error(`READABLE_FAIL_AT=${at}：这个项目没有架构这一份，算法设计首页不出模块一览，注入点没有可下手的地方`);
  if (at === 'design-rule-drop' && !facts.designDocs[0].rules.length) throw new Error(`READABLE_FAIL_AT=${at}：第一份设计详述 ${redact(facts.designDocs[0].file).text} 里没有现行规则，没有可少出的那一行`);
  return at;
}

// 入口：模型 → 算法设计这一份的全部页面（项目没有设计详述时交回 null），外加总首页上那一条目录项；title 是配置的标题（这里过隐去，同现有的架构文档）。
// ofModule(id)：这个模块对应的设计详述（[{ file, name, href, within }]，file 是隐去之后的来源路径，href 相对 docs/readable/，within 是「这个模块 M 个文件里 N 个在它的代码范围内」；可空）
// ——架构的模块页那一行「设计详述：」用它。
export function renderDesign(facts, { title }) {
  const inj = injection(facts);
  if (!facts.designDocs.length) return null;
  const shown = redact(title).text, v = view(facts);
  const files = [];
  const stats = { docs: v.docs.length, rules: 0, untested: 0, superseded: 0, chapters: 0, blocks: 0, hidden: 0, listHidden: v.hits.reduce((s, h) => s + h.n, 0) };
  facts.designDocs.forEach((src, i) => {
    const d = v.docs[i], dir = docDir(i), pre = `designdoc:${nn(i)}/`;
    const r = renderSpec(src, { title: shown, doc: { dir, depth: 2, name: null, up: [CRUMB], what: '设计详述', banner: banner(d.rules.length), inject: i === 0 ? 'design-doc-render' : null, anchor: pre } });
    Object.assign(d, { name: r.name, href: `${dir.slice('design/'.length)}/index.html`, rulesHref: `${dir.slice('design/'.length)}/rules.html`, home: `${dir}/index.html` });
    // 规则在章页上的地址由 renderSpec 交回；找不到落点的是出页面这一步才知道的，接在事实的结构缺口后面一起列（D 节），核对那边自己判断同一件事。
    d.gaps.push(...unplaced(d, r.places));
    files.push(...r.files, rulesPage(d, { dir, places: r.places, title: shown, crumb: CRUMB, drop: inj === 'design-rule-drop' && i === 0 }));
    stats.rules += d.rules.length; stats.untested += d.rules.filter((x) => !x.tests.length).length; stats.superseded += d.superseded.length;
    stats.chapters += r.stats.pages; stats.blocks += r.stats.blocks; stats.hidden += r.stats.hidden;
  });
  const byFile = new Map(v.docs.map((d) => [d.raw, d])), byId = new Map(v.modules.map((m) => [m.id, m]));
  const ofModule = (id) => { const m = byId.get(id); return (m?.designDocs ?? []).map((x) => { const d = byFile.get(x.file); return { file: d.file, name: d.name, href: d.home, within: within(m.total, x.files) }; }); };
  return {
    entry: { href: HOME, label: DESIGN, summary: `设计详述 ${stats.docs} 份、现行规则 ${stats.rules} 条（没有测试的 ${stats.untested} 条）` },
    files: [indexPage(v, shown, inj === 'design-module-flip'), ...files], stats, ofModule,
  };
}
