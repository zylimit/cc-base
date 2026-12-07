// biz-guide-kit.mjs —— 业务入门与上手指南两份共用的小件：现成文档的逐块页、导读区、隐去的记账
// （第五期契约 docs/readable-spec/phase5-biz-guide-contract.md D 节；规格 REQ-DOC-010、REQ-DOC-009）。只出字符串。
// 逐块页照 arch-docs.mjs 的办法经 renderSpec 的 doc 参数出：分章、块、地址、图、隐去都是需求规格那一套，这里只给放在哪（<份>/doc-<两位序号>/）、
// 从各自首页过来的面包屑、顶上的横条（不带 data-block，读回页面时不算任何一块的字），以及块的锚点前面那一截 <份>doc:<两位序号>/——
// 口径与上手文档里的条目也可能以 [REQ-…] 开头，不接就与需求规格那一份的锚点撞名（同 archdoc:）。这两份不认出页面这一侧的注入点。
// 导读区同测试设计首页的写法（test.mjs 的 docNote）：说明带状态，过期的照显、上面加横条；没写的写「还没有导读」。
// 隐去的记账同测试设计（test.mjs 的 view）：取自来源的字每个字段过一遍隐去，同一处的同一项并成一行；一个字段只过一次、只记一回，
// 字段里换掉几段记几处。逐块页的隐去由 renderSpec 自己记（它的 stats.hidden），这里不重复记。
import { renderSpec } from './spec.mjs';
import { code, attrs } from './layout.mjs';
import { TODO } from './arch-kit.mjs';
import { noteHtml, noteMark, noteState, STALE_TEXT } from './note.mjs';
import { redact } from '../sensitive.mjs';

export const nn = (i) => String(i + 1).padStart(2, '0');
// 「取自来源 · 需求规格」这类出处标记：同第一期的「取自来源」一个样式，后面点明取自哪一样。
export const fromMark = (what) => `<span class="o o-fact">取自来源 · ${what}</span>`;

// 现成文档的逐块页。docs：事实里的那几份（每一项与 archDocs 同一个形状）；area：biz 或 guide；home：首页的名字；what：这几份叫什么（口径库、上手文档）。
// 每一份交回 renderSpec 的结果，外加 href：从首页链到它的清单页（相对 <area>/）。
export function docPages(docs, { area, home, what, title }) {
  const banner = (file) => `<div class="notice" role="note"><p>${fromMark(what)} 这是 ${code(file)} 的原文，一个字不加、一个字不少，只是排法不同；导读与别的几份见<a href="../index.html">${home}首页</a>。</p></div>`;
  return docs.map((d, i) => {
    const dir = `${area}/doc-${nn(i)}`;
    const r = renderSpec(d, { title, doc: { dir, depth: 2, name: null, up: [[home, `${area}/index.html`]], what, banner, inject: null, anchor: `${area}doc:${nn(i)}/` } });
    return { ...r, href: `doc-${nn(i)}/index.html` };
  });
}

// 导读区：anchor 是 doc:biz 或 doc:guide；stale 是过期横条后半句的为什么；next 是没写时「还没有导读」后面那句先看什么。
export function intro(anchor, n, { stale, next }) {
  const body = !n ? `<p class="muted">还没有导读。${next}</p>`
    : `${noteState(n) === 'stale' ? `<div class="notice" role="note"><p>${STALE_TEXT}（${stale}）</p></div>\n` : ''}<div class="note" data-k="note">\n${noteHtml(n.text)}\n</div>`;
  return `<section${attrs({ 'data-note': anchor, 'data-state': noteState(n) })}>\n<h2>导读 ${n ? noteMark(n) : TODO}</h2>\n${body}\n</section>`;
}

// 隐去的记账：r(原文, 在哪, 哪一项) 交回隐去之后的字，换掉了的按「在哪 + 哪一项」并成一行记处数；add 直接记一笔（规则与例外各块的隐去由 scrubSpec 算好）。
export function ledger() {
  const seen = new Map();
  const add = (where, what, n) => {
    if (!n) return;
    const key = `${where}\0${what}`, h = seen.get(key);
    if (h) h.n += n; else seen.set(key, { where: redact(where).text, what, n });
  };
  const r = (s, where, what) => { const o = redact(String(s)); add(where, what, o.hits); return o.text; };
  return { r, add, hits: () => [...seen.values()] };
}
