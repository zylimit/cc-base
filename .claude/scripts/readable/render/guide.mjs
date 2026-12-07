// guide.mjs —— 上手指南这一份的页面：首页 guide/index.html，现成的上手文档各份的逐块页 guide/doc-<两位序号>/
// （第五期契约 docs/readable-spec/phase5-biz-guide-contract.md D 节；规格 REQ-DOC-009）。
// 为什么有它：接手的人要照着装好环境、把项目跑起来、把测试跑通、完成一次示范性的小改动。「要有人真跑一遍」这一半机器做不了：
// 框架只出文档与核对单，四步跑没跑过只照人记的写（docs/readable-src/runs.json），不凭别的推断「跑过」。
// 导读 doc:guide 是 AI 写的四步怎么做；导读下方标导读版本（导读正文指纹的前 8 位，事实里的 noteVersion），人照着跑的时候把它抄进记录——
// 导读改了，之前的「跑过」就不作数，核对单那一行另标「导读改过（跑的时候是 <旧版本>），之后没人再跑过」；记录没带版本的不标。
// 首页依次：导读 → 导读版本（有导读才标）→ 核对单「照着跑过没有」四行 → 记录对不上的（有才出）→ 现成的上手文档入口（份名、几章，链到逐块页）。
// 没有现成的上手文档（配置的 guides 是空数组，没有 README 的项目）照样出这一份，照实写「项目里没有现成的上手文档」，内容靠导读。
// 读回标记：导读版本 data-section="version"，核对单 data-section="runs"、一步一行 data-row（步骤的 id）、要比的格子 data-k；
// 记录对不上的 data-section="problems"；上手文档入口 data-section="docs"、一份一行 data-row（隐去之后的路径）。核对在 check-biz-guide.mjs。
// 谁、备注、跑的时候的导读版本、对不上的位置与说明是人写的字（或带着人写的字），同取自来源的路径一样过隐去（记账见 biz-guide-kit.mjs）。
// 测试注入点（E 节末尾）：READABLE_FAIL_AT=guide-run-flip 核对单里第一条有记录的那一步写成「没人跑过」，落盘前的自检该拦下；
// 没有上手指南这一份、或四步都没人跑过，没有可下手的地方，直接报错，不悄悄什么都不做。
import { esc, code, page, table } from './layout.mjs';
import { CSS, k, row, section, pathCode, redactions } from './arch-kit.mjs';
import { docPages, intro, ledger } from './biz-guide-kit.mjs';
import { redact } from '../sensitive.mjs';

export const GUIDE = '上手指南';
const HOME = 'guide/index.html', RUNS = 'docs/readable-src/runs.json';
// A 节：四步的说法（事实里的 runs 已按 env、run、test、change 的先后排好）；D 节的几句原话。
const STEP = { env: '装好环境', run: '把项目跑起来', test: '把测试跑通', change: '完成一次示范性的小改动' };
const RESULT = { pass: '通过', fail: '没通过' };
const NONE = '没人跑过', NO_DOCS = '项目里没有现成的上手文档';
const changed = (old) => `导读改过（跑的时候是 ${old}），之后没人再跑过`;
const STALE_WHY = '写完之后上手文档、测试的分层与怎么跑、代码目录或根目录下的构建与依赖文件变了，这段导读可能已经过期'; // C 节：doc:guide 的指纹算这几样

// 页面用的副本：人写的字与取自来源的字过隐去，换掉的记账；传进来的事实不动。latest.guide 留原文给比版本用，shownGuide 是显示的那一份。
function view(facts, led) {
  const g = facts.guide, n = facts.notes?.['doc:guide'];
  const rec = (l) => l && { ...l, by: led.r(l.by, RUNS, '记录的「谁」'), note: l.note == null ? null : led.r(l.note, RUNS, '记录的备注'), shownGuide: l.guide == null ? null : led.r(l.guide, RUNS, '记录的导读版本') };
  return {
    note: n && { ...n, text: led.r(n.text, '说明 doc:guide', '说明的正文') },
    runs: g.runs.map((x) => ({ step: x.step, latest: rec(x.latest) })),
    problems: g.problems.map((p) => ({ where: led.r(p.where, RUNS, '对不上的位置'), problem: led.r(p.problem, RUNS, '对不上的说明') })),
  };
}

// 核对单（D 节）：四行，每行步骤名、最新一条记录（谁、哪天、通过 / 没通过）、备注，或「没人跑过」；flipAt 是注入点写反的那一行（没设是 -1）。
function runsSection(v, version, flipAt) {
  const rows = v.runs.map((x, i) => {
    const l = i === flipAt ? null : x.latest;
    const rec = !l ? `<span class="muted" data-k="none">${NONE}</span>`
      : `<span data-k="by">${esc(l.by)}</span>，<span data-k="on">${esc(l.on)}</span>，<span data-k="result">${RESULT[l.result]}</span>`
        + (l.guide != null && l.guide !== version ? `<br><span class="o o-stale" data-k="changed">${esc(changed(l.shownGuide))}</span>` : '');
    return row(x.step, [`<span data-k="step">${STEP[x.step]}</span><br><code data-k="id">${esc(x.step)}</code>`, rec, l && l.note != null ? k('remark', esc(l.note)) : '']);
  });
  return section('runs', `<h2>照着跑过没有</h2>\n<p class="muted">四步有没有人真照着跑过，只照人记在 ${code(RUNS)} 里的写，机器不替人判断：每一步列最新的一条（同一步记了几次的取日期最晚的），通过与没通过都照写。`
    + `导读改了，之前的「跑过」就不作数，那一行会写明；照着跑的时候，把上面的导读版本抄进记录的 <code>guide</code>。</p>\n`
    + table(['步骤', '最新一条记录（谁、哪天、结果）', '备注'], rows, ['200px', null, '34%']));
}

function problemsSection(v) {
  const rows = v.problems.map((p) => row(p.where, [k('where', code(p.where)), k('problem', esc(p.problem))]));
  return section('problems', `<h2>记录对不上的（${v.problems.length} 条）</h2>\n<p class="muted">${code(RUNS)} 里这几条写得对不上，没有用；改好之前，上面的核对单不算它们。</p>\n`
    + table(['哪一条', '怎么对不上'], rows, ['200px', null]));
}

// 现成的上手文档入口（D 节）：份名链到逐块页、来源的路径、几章；没有时只写那一句「没有」。
function docsSection(docs) {
  if (!docs.length) return section('docs', `<h2>现成的上手文档</h2>\n<p class="muted" data-k="none">${NO_DOCS}</p>`);
  const rows = docs.map((d) => row(d.key, [`<a href="${esc(d.href)}" data-k="name">${esc(d.name)}</a>`, k('key', pathCode(d.key)), k('chapters', String(d.chapters))]));
  return section('docs', `<h2>现成的上手文档（${docs.length} 份）</h2>\n<p class="muted">项目里原有的上手文档（配置的 <code>guides</code>），照配置的先后；点份名看原文（分章照排），一个字不加、一个字不少。</p>\n`
    + table(['上手文档', '来源的路径', '几章'], rows, [null, '36%', '72px']));
}

// 注入点（见文件头）：设的不是这一份的交回 -1；设了而没有可下手的地方直接报错；否则交回核对单里第一条有记录的那一行。
function injection(facts) {
  const at = process.env.READABLE_FAIL_AT;
  if (at !== 'guide-run-flip') return -1;
  if (!facts.guide) throw new Error(`READABLE_FAIL_AT=${at}：这个项目没有上手指南这一份（配置里没有 guides 这一项），注入点没有可下手的地方`);
  const i = facts.guide.runs.findIndex((x) => x.latest);
  if (i < 0) throw new Error(`READABLE_FAIL_AT=${at}：核对单四步都没人跑过，没有可写成「没人跑过」的那一行`);
  return i;
}

// 入口：模型 → 上手指南这一份的全部页面（事实里 guide 为 null 时交回 null），外加总首页上那一条目录项；title 是配置的标题（这里过隐去）。
export function renderGuide(facts, { title }) {
  const flipAt = injection(facts);
  if (!facts.guide) return null;
  const shown = redact(title).text, led = ledger(), g = facts.guide, v = view(facts, led);
  const pages = docPages(g.docs, { area: 'guide', home: GUIDE, what: '上手文档', title: shown });
  const docs = g.docs.map((d, i) => ({ key: led.r(d.file, d.file, '路径'), name: pages[i].name, href: pages[i].href, chapters: pages[i].stats.pages }));
  const ran = g.runs.filter((x) => x.latest).length, hits = led.hits();
  const body = [
    redactions(hits),
    `<h1>${GUIDE}</h1>`,
    '<p class="lead">接手的人照着这一份装好环境、把项目跑起来、把测试跑通、完成一次示范性的小改动。导读是 AI 写的四步怎么做，不是来源本身；现成的上手文档是项目里原有的，原文照排。</p>',
    intro('doc:guide', v.note, { stale: STALE_WHY, next: '先看下面的核对单与现成的上手文档。' }),
    g.noteVersion ? `<p data-section="version">导读版本 <code data-k="version">${esc(g.noteVersion)}</code> <span class="muted">（导读正文的指纹前 8 位，导读改一个字它就变；草稿与已抽审一样标）</span></p>` : '',
    runsSection(v, g.noteVersion, flipAt),
    ...(v.problems.length ? [problemsSection(v)] : []),
    docsSection(docs),
  ].filter(Boolean).join('\n');
  const home = { path: HOME, html: page({ title: [GUIDE, shown].join(' · '), depth: 1, crumbs: [['文档首页', 'index.html'], [GUIDE]], body, css: CSS }) };
  return {
    entry: { href: HOME, label: GUIDE, summary: `现成的上手文档 ${docs.length} 份；照着跑过 ${ran} 步（四步里）` },
    files: [home, ...pages.flatMap((p) => p.files)],
    stats: { pages: 1 + pages.reduce((s, p) => s + p.files.length, 0), docs: pages.length, hidden: hits.reduce((s, h) => s + h.n, 0) + pages.reduce((s, p) => s + p.stats.hidden, 0) },
  };
}
