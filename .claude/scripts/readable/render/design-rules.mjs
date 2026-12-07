// design-rules.mjs —— 算法设计里每份设计详述的规则表 design/doc-<两位序号>/rules.html
// （第五期契约 docs/readable-spec/phase5-design-contract.md D 节「每一份另出一页规则表」；规格 REQ-DOC-003）。
// 为什么有它：设计详述照原文换排之后是几章长文，接手的人要先有一张单子——这个模块现行的规则有哪几条、各落在哪段代码、
// 用了哪些常量、有没有测试守着——再点编号去章页上读正文。表里的字都取自设计详述：编号、标题、「代码」「常量」两个字段；
// 守着它的测试是测试文件里标了这个编号的地方。没有 AI 写的说明；常量的值对不对这里不比，那是 design-trace 的事。
// 代码文件的行号不上页面（架构稿 §8），「代码」那一栏照字段里写的出；设计详述与测试文件的行号照写。
// 「代码」「常量」两栏按等宽字体显示、行内记号不显示（D 节）：字段的原文多半是一串反引号括起的名字，原样显示读者看到的是一堆反引号。
// 去记号用需求规格那一份现成的行内换排（spec-inline.mjs 的 inline），不另写一套；先隐去（design.mjs 的 view）再换排，核对那边同一个先后。
// 读回标记同架构那一份（arch-kit.mjs）：一条规则一行 data-row（值是编号），要比的格子 data-k，两段各在自己的 data-section 里。
// 行的 id 由 rule:<编号> 推出（「a- 加它的指纹前 8 位」，与章页上条目地址的推法相同），行上另带 data-anchor="rule:<编号>"。
// 只读文档模型（经 design.mjs 隐去过的那一份）、只出字符串，落盘在 publish.mjs。
import { esc, code, at, page, table, origin } from './layout.mjs';
import { inline } from './spec-inline.mjs';
import { fingerprint } from '../model.mjs';
import { CSS, k, row, section, none } from './arch-kit.mjs';

export const ruleDomId = (id) => `a-${fingerprint(`rule:${id}`).slice(0, 8)}`;
// 这一页多要的样式：「代码」「常量」两栏整格等宽（字段里不带反引号的字也是代码里的名字）。
const RULES_CSS = `${CSS}\n.rf{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;font-size:13px}`;

// 在章页上找不到落点的规则（D 节）：规则的编号照 design-trace 的口径认，章页照需求规格那一套切块，两处对围栏的认法不同时
// （少见的围栏写法），这一边认作规则标题的那一行，那一边切在围栏里、不是一块标题。不让生成失败：规则表上这条的编号不带链接照出，
// 这一份的结构缺口里记一条。places 是 renderSpec 交回的「来源的行号 → 页面文件#id」，这里不另算一遍。
export const unplaced = (d, places) => [...d.rules, ...d.superseded].filter((r) => !places.has(r.line))
  .map((r) => `规则 ${r.id}（第 ${r.line} 行）在章页上找不到对应的那一块`);

// d：隐去过的一份（file、name、rules、superseded）；dir：这一份的目录（相对 docs/readable/）；places：renderSpec 交回的标题地址；
// title：文档集的标题（已隐去）；crumb：面包屑里算法设计那一级。
// drop：测试注入点 READABLE_FAIL_AT=design-rule-drop（第五期契约 E 节末尾，由 design.mjs 判断后交进来）——少出第一条规则那一行，报的数不动。
export function rulesPage(d, { dir, places, title, crumb, drop = false }) {
  const link = (r) => (places.has(r.line) ? `<a href="${esc(places.get(r.line))}">${code(r.id)}</a>` : code(r.id));
  const field = (key, text) => (text === '' ? '<span class="muted">没写</span>' : k(key, `<span class="pre rf">${inline(text)}</span>`));
  const tests = (r) => (r.tests.length
    ? `<span data-k="tests">${r.tests.length}</span> 个<ul class="pairs">${r.tests.map((t) => `<li>${at(t.file, t.line)}</li>`).join('\n')}</ul>`
    : '<span class="muted">没有测试</span>');
  const rules = (drop ? d.rules.slice(1) : d.rules).map((r) => ({
    attrs: { 'data-row': r.id, id: ruleDomId(r.id), 'data-anchor': `rule:${r.id}` },
    cells: [k('id', link(r)), k('title', esc(r.title)), field('code', r.code), field('constants', r.constants), tests(r)],
  }));
  const gone = d.superseded.map((r) => row(r.id, [k('id', link(r)), k('title', esc(r.title)), k('line', `第 ${r.line} 行`)]));
  const untested = d.rules.filter((r) => !r.tests.length).length;
  const loose = unplaced(d, places).length ? '编号不带链接的，是它在章页上找不到对应的那一块，列在算法设计首页的结构缺口里。' : '';
  const body = [
    `<h1>${esc(d.name)} · 规则表</h1>`,
    `<p class="lead">现行规则 ${d.rules.length} 条，其中没有测试的 ${untested} 条；已取代 ${d.superseded.length} 条。取自 ${code(d.file)} ${origin('fact')}</p>`,
    `<p class="muted">编号、标题与「代码」「常量」两栏取自设计详述里那一条，两栏按等宽字体显示、行内记号不显示，没写的字段写「没写」；规则的正文点编号到章页上读。${loose}守着它的测试是测试文件里标了这个编号的地方，写文件与行号。常量的值与代码对不对这一页不比。</p>`,
    section('rules', `<h2>现行规则（${d.rules.length} 条）</h2>\n${rules.length
      ? table(['编号', '一句话标题', '代码', '常量', '守着它的测试'], rules, ['132px', '24%', null, '18%', '24%'])
      : none('这一份里没有现行规则')}`),
    ...(gone.length ? [section('superseded', `<h2>已取代的规则（${gone.length} 条）</h2>\n<p class="muted">取代记录里的条目，标题照原文；它们不是现行的规则。</p>\n${table(['编号', '标题', '在设计详述的'], gone, ['132px', null, '132px'])}`)] : []),
  ].join('\n');
  return { path: `${dir}/rules.html`, html: page({ title: ['规则表', d.name, crumb[0], title].join(' · '), depth: 2,
    crumbs: [['文档首页', 'index.html'], crumb, [d.name, `${dir}/index.html`], ['规则表']], body, css: RULES_CSS }) };
}
