// biz.mjs —— 业务入门这一份的页面：首页 biz/index.html，口径库各份的逐块页 biz/doc-<两位序号>/
// （第五期契约 docs/readable-spec/phase5-biz-guide-contract.md D 节；规格 REQ-DOC-010）。
// 为什么有它：接手团队约 10 人（架构 1、开发 6、测试 3），用户的原话「他们必须懂业务知识」——读者先读这一份：这里的东西叫什么、规则按什么算。
// 页面上的字只取两样现成的：需求规格里「规则与例外」那一章（不另切，用需求规格事实里那一章的块）与项目根 domain/ 下的口径库，
// 都是原文照排、一个字不加不少；AI 写的只有导读 doc:biz，标明是导读。
// 首页三段：导读 → 规则与例外（逐块照出，头上一句链回人读版需求规格的那一章）→ 口径库各份的入口（份名、条目几条，链到逐块页）。
// 规则与例外的块在首页上照需求规格那一套排（spec-blocks.mjs 的 renderBlocks）：块的序号（data-block）在这一章里从 1 重编、父项跟着换，
// 锚点前面接 bizrules:，免得与需求规格那一份的锚点撞名（同 archdoc:）；那一章在需求规格页上的地址取 renderSpec 交回的 places，
// 按那一章标题的来源行号查，不照分章的规矩另算一遍（同算法设计的规则表）。
// 读回标记：规则与例外那一句 data-section="rules"（链回那一章的链接 data-k="chapter"，没有这一章时 data-k="none"），
// 口径库入口 data-section="domain"、一份一行 data-row（隐去之后的路径），要比的格子 data-k；核对在 check-biz-guide.mjs。
// 只在有业务入门这一份时出（事实里 biz 不是 null），只读文档模型、只出字符串；隐去的记账见 biz-guide-kit.mjs。
// 测试注入点（E 节末尾）：READABLE_FAIL_AT=biz-rule-drop 首页的规则与例外少出第一块，落盘前的自检（check-biz-guide.mjs 第 2 项）该拦下——
// 另两个注入点一个在取事实那一侧、一个只碰核对单，都够不着自检里业务入门首页那一项。没有业务入门这一份、没有规则与例外这一章
// 或那一章只有标题，没有可下手的地方，直接报错，不悄悄什么都不做。
import { esc, code, page, table } from './layout.mjs';
import { CSS, k, row, section, pathCode, redactions } from './arch-kit.mjs';
import { renderBlocks, SPEC_CSS } from './spec-blocks.mjs';
import { blockIds } from './spec-figures.mjs';
import { scrubSpec } from './spec-scrub.mjs';
import { docPages, intro, ledger, fromMark } from './biz-guide-kit.mjs';
import { redact } from '../sensitive.mjs';

export const BIZ = '业务入门';
const HOME = 'biz/index.html';
const NO_RULES = '需求规格里没有规则与例外这一章', NO_SPEC = '没配需求规格', NO_DOMAIN = '项目里没有口径库（domain/）'; // D 节的原话
// 没有这一章时那句「没有」（D 节）：没配需求规格的另说一句，不说「需求规格里没有」——读者会回头去找一份不存在的规格。首页那一句与总首页清单的摘要同用它。
const noRules = (facts) => (facts.spec ? NO_RULES : NO_SPEC);
// D 节：条目数的数法写在表下（口径库没有固定模板，试点样张里一条口径一个标题、七栏写成列表）。
const HOW = '条目数的数法：不算当份名的第一个一级标题，数余下最深一级标题的个数，一个都没有记 0——口径库没有固定模板，一条口径一个标题、七栏写成列表是常见的写法。';
const STALE_WHY = '写完之后规则与例外的条目、口径库的份数或标题变了，这段导读可能已经过期'; // C 节：指纹只算锚点、路径与各级标题，不算正文

// 条目几条（D 节）：不算当份名的第一个一级标题，数余下最深一级标题的个数，一个都没有记 0。
function entries(blocks) {
  const first = blocks.find((b) => b.kind === 'heading' && b.level === 1), rest = blocks.filter((b) => b.kind === 'heading' && b !== first);
  if (!rest.length) return 0;
  const deep = Math.max(...rest.map((b) => b.level));
  return rest.filter((b) => b.level === deep).length;
}

// 规则与例外那一章的块：事实里那一章的锚点按先后取回需求规格的块，序号从 1 重编、父项跟着换（列表子项挂在谁下面照旧）。
function rulesOf(spec, rules) {
  const by = new Map(spec.blocks.map((b) => [b.anchor, b])), list = rules.blocks.map((a) => by.get(a)), no = new Map(list.map((b, i) => [b.n, i + 1]));
  return { file: spec.file, blocks: list.map((b, i) => ({ ...b, n: i + 1, parent: b.parent == null ? null : (no.get(b.parent) ?? null) })) };
}

// 规则与例外（D 节）：头上一句标出处、链回人读版需求规格的那一章，下面逐块照出；没有这一章时只写那一句「没有」（没配需求规格的另一句，见 noRules）。
// drop：注入点 biz-rule-drop（见文件头；injection 判过有可下手的地方才是 true）——少出第一块，别的照出。
function rulesPart(facts, places, led, drop) {
  const rules = facts.biz.rules, head = '<h2>规则与例外</h2>';
  if (!rules) return `<section>\n${head}\n<p data-section="rules"><span class="muted" data-k="none">${noRules(facts)}</span></p>\n</section>`;
  const s = scrubSpec(rulesOf(facts.spec, rules));
  for (const h of s.hits) led.add(facts.spec.file, `规则与例外的原文（第 ${h.line} 行）`, h.n);
  const blocks = s.blocks.map((b) => ({ ...b, anchor: `bizrules:${b.anchor}` })).slice(drop ? 1 : 0);
  const h2 = facts.spec.blocks.filter((b) => b.kind === 'heading' && b.level === 2)[rules.chapter - 1], at = h2 && places?.get(h2.line);
  if (!at) throw new Error(`业务入门：需求规格第 ${rules.chapter} 个二级标题在人读版需求规格的页面上找不到地址`); // 地址由 renderSpec 交回，查不到是模型或接线的错
  const lead = `<p data-section="rules">${fromMark('需求规格')} 下面逐块照出 ${code(led.r(facts.spec.file, facts.spec.file, '路径'))} 里「规则与例外」这一章，一个字不加、一个字不少，只是排法不同；`
    + `它在整份规格里的上下文见<a href="${esc(`../spec/${at}`)}" data-k="chapter">人读版需求规格第 ${String(rules.chapter).padStart(2, '0')} 章</a>。</p>`;
  const body = blocks.length ? `<div class="spec">\n${renderBlocks(blocks, '', blockIds(blocks))}\n</div>` : '<p class="muted">这一章只有标题，下面没有内容。</p>';
  return `<section>\n${head}\n${lead}\n${body}\n</section>`;
}

// 口径库各份的入口（D 节）：一份一行，份名链到逐块页、来源的路径、条目几条，表下写明条目数的数法；没有口径库时只写那一句「没有」。
function domainPart(docs) {
  if (!docs.length) return section('domain', `<h2>口径库</h2>\n<p class="muted" data-k="none">${NO_DOMAIN}</p>`);
  const rows = docs.map((d) => row(d.key, [`<a href="${esc(d.href)}" data-k="name">${esc(d.name)}</a>`, k('key', pathCode(d.key)), k('entries', String(d.entries))]));
  return section('domain', `<h2>口径库（${docs.length} 份）</h2>\n<p class="muted">一域一份，照文件名排；点份名看这一份的原文（分章照排）。</p>\n`
    + `${table(['口径库', '来源的路径', '条目'], rows, [null, '36%', '72px'])}\n<p class="muted">${HOW}</p>`);
}

// 注入点（见文件头）：设的不是这一个交回 false；设了而没有可下手的地方直接报错；否则交回 true，由 rulesPart 少出第一块。
function injection(facts) {
  const at = process.env.READABLE_FAIL_AT;
  if (at !== 'biz-rule-drop') return false;
  if (!facts.biz) throw new Error(`READABLE_FAIL_AT=${at}：这个项目没有业务入门这一份——${NO_DOMAIN}，${noRules(facts)}——注入点没有可下手的地方`);
  if (!facts.biz.rules) throw new Error(`READABLE_FAIL_AT=${at}：${noRules(facts)}，首页上没有规则与例外的块，注入点没有可下手的地方`);
  if (!facts.biz.rules.blocks.length) throw new Error(`READABLE_FAIL_AT=${at}：规则与例外这一章只有标题，没有可少出的那一块`);
  return true;
}

// 入口：模型 → 业务入门这一份的全部页面（事实里 biz 为 null 时交回 null），外加总首页上那一条目录项；title 是配置的标题（这里过隐去，同算法设计）。
// places：需求规格那一份 renderSpec 交回的地址（标题的来源行号 → 章页上的地址），没配需求规格时是 null（那时也没有规则与例外这一章）。
export function renderBiz(facts, { title, places = null }) {
  const drop = injection(facts);
  if (!facts.biz) return null;
  const shown = redact(title).text, led = ledger(), n = facts.notes?.['doc:biz'];
  const note = n && { ...n, text: led.r(n.text, '说明 doc:biz', '说明的正文') };
  const rules = rulesPart(facts, places, led, drop);
  const pages = docPages(facts.biz.domainDocs, { area: 'biz', home: BIZ, what: '口径库', title: shown });
  const docs = facts.biz.domainDocs.map((d, i) => ({ key: led.r(d.file, d.file, '路径'), name: pages[i].name, href: pages[i].href, entries: entries(d.blocks) }));
  const hits = led.hits(), body = [
    redactions(hits),
    `<h1>${BIZ}</h1>`,
    '<p class="lead">接手的人先读这一份：这门业务是干什么的、东西叫什么、规则按什么算。规则与例外取自需求规格，口径取自项目根 <code>domain/</code> 下的口径库，都是原文照排、一个字不加不少；导读是 AI 写的，不是来源本身。</p>',
    intro('doc:biz', note, { stale: STALE_WHY, next: '先看下面的规则与例外，再点进口径库各份。' }),
    rules,
    domainPart(docs),
  ].filter(Boolean).join('\n');
  const home = { path: HOME, html: page({ title: [BIZ, shown].join(' · '), depth: 1, crumbs: [['文档首页', 'index.html'], [BIZ]], body, css: `${CSS}\n${SPEC_CSS}` }) };
  const ruleBlocks = facts.biz.rules ? facts.biz.rules.blocks.length : 0;
  return {
    entry: { href: HOME, label: BIZ, summary: `${facts.biz.rules ? `规则与例外 ${ruleBlocks} 块` : noRules(facts)}、口径库 ${docs.length} 份` },
    files: [home, ...pages.flatMap((p) => p.files)],
    stats: { pages: 1 + pages.reduce((s, p) => s + p.files.length, 0), docs: pages.length, hidden: hits.reduce((s, h) => s + h.n, 0) + pages.reduce((s, p) => s + p.stats.hidden, 0) },
  };
}
