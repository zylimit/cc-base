// check-biz-guide.mjs —— 核对的一项：业务入门与上手指南两份的页面与重新取的事实逐项相同
// （第五期契约 docs/readable-spec/phase5-biz-guide-contract.md E 节；规格 REQ-DOC-010、REQ-DOC-009、REQ-DOC-007）。
// 为什么有它：这两份最贵的错，一是规则或口径少了一块、错了一个字（读者拿它当业务的准），二是核对单把没人跑过的写成跑过、
// 或导读改过之后还当「跑过」——接手的人以为照着做一定行得通。所以不信出页面的代码：架构稿 §3 禁边，这里不 import render/ 下的任何东西，
// 页面靠 check-read.mjs 照读回标记读回来（各段 data-section、一行一条 data-row、要比的格子 data-k），与入口重新取的 facts.biz、facts.guide 比：
//   1 口径库与上手文档各份零丢失：照现有的架构文档的办法，每一份跑需求规格那一项（check-spec.mjs 的 specFacts），页面在 biz/doc-<两位序号>/、
//     guide/doc-<两位序号>/ 下，kind 把 spec- 换成 biz- 或 guide-，where 里写明是哪一份；
//   2 业务入门首页：规则与例外各块照同一项读回比（块数、每块的字，kind 换成 biz-rules-；块的序号在这一章里从 1 重编，这里照同一个规矩自己编），
//     头上那一句链回需求规格那一章的字与地址（到 spec/s-<章号>.html 上找那个二级标题的块、读它的 id，不看出页面那边算好的地址），
//     没有这一章时那句「没有」的字（没配需求规格的是另一句「没配需求规格」）；口径库入口各行的份名、链接地址、路径、条目数，没有口径库时那句「没有」的字；
//   3 上手指南首页：导读版本那一句（没有导读时不该有）；核对单四行逐格比——步骤名、谁、哪天、结果、备注、「导读改过……之后没人再跑过」或「没人跑过」，
//     显示出来的字都比、不只比属性，行不多不少；有才出的记录对不上的；现成的上手文档入口各行的份名、链接地址、路径、几章，没有时那句「没有」的字。
//   两份首页的导读区照说明的老规矩比（借 check-db.mjs 的 noteRegions，报 note-mismatch，同测试设计首页的 doc:test）。
// 份名、条目数、几章、步骤名这里照契约自己算：份名取第一个一级标题去记号、隐去之后的字，没有就取文件名；条目数不算那个一级标题，数余下最深一级标题的个数；
// 几章是二级标题的个数，第一个二级标题之前有内容的多一章（同人读版需求规格的分章）。页面上显示的是隐去后的字，比之前事实这一边也过隐去、压空白。
// 项目里两份都没有（事实里 biz、guide 都是 null）时这一项什么都不做、摘要里也不多一句，check 的输出与加它之前逐字节相同。
// 测试注入点 guide-run-flip 在出页面那一侧（render/guide.mjs），由第 3 项拦下；biz-rule-drop 也在出页面那一侧（render/biz.mjs），首页的规则与例外少出第一块，
// 由第 2 项拦下——落盘前的自检里只有这一项读业务入门首页，少了它这个注入点就拦不下；biz-doc-cut 在取事实那一侧，由还原自检拦下。
import { cmp } from './model.mjs';
import { findAll, textOf, squash, plainMarks } from './check-read.mjs';
import { key as red, shown, opt, differ, NO_CELL, isA, rows as rowsOf } from './check-arch-rows.mjs';
import { specFacts } from './check-spec.mjs';
import { noteRegions } from './check-db.mjs';

const BIZ_HOME = 'biz/index.html', GUIDE_HOME = 'guide/index.html';
const nn = (i) => String(i + 1).padStart(2, '0'), pad = (n) => String(n).padStart(2, '0');
// D 节的几句原话与 A 节四步的说法，照契约自己写一份。
const NO_RULES = '需求规格里没有规则与例外这一章', NO_SPEC = '没配需求规格', NO_DOMAIN = '项目里没有口径库（domain/）', NO_DOCS = '项目里没有现成的上手文档', NONE = '没人跑过';
const STEP = { env: '装好环境', run: '把项目跑起来', test: '把测试跑通', change: '完成一次示范性的小改动' };
const RESULT = { pass: '通过', fail: '没通过' };
const changed = (old) => `导读改过（跑的时候是 ${old}），之后没人再跑过`;
const LABEL = {
  chapter: '链回需求规格那一章的字', link: '链接的地址', none: '「没有」那一句', name: '份名', key: '来源的路径', entries: '条目数', chapters: '几章', version: '导读版本',
  step: '步骤名', id: '步骤的 id', by: '谁', on: '哪天', result: '结果', remark: '备注', changed: '「导读改过……之后没人再跑过」', where: '哪一条', problem: '怎么对不上',
};
const isH = (b, level) => b.kind === 'heading' && (level == null || b.level === level);
const rows = (tree, name, what, fields, want, add, o = {}) => rowsOf(tree, name, what, fields, want, add, { ...o, label: LABEL });
// 一格里的链接：带 data-k 的那个元素自己是 <a>，或它里面的 <a>；没有链接就没有这一项。
const linkOf = (node, key) => { const c = findAll(node, (n) => n.attrs['data-k'] === key), a = c.flatMap((x) => (isA(x) ? [x] : findAll(x, isA))); return a.length ? a.map((x) => x.attrs.href ?? '').join('、') : undefined; };
const sectionsOf = (tree, name) => findAll(tree, (n) => n.attrs['data-section'] === name);

// 段里不在行里的格子（同 check-test.mjs 的 cells）：段恰有一处，want 里每一项显示的字相同——值是 undefined 的那一项页面上不该有；不多出别的 data-k。
// 行（data-row）、换排的块（data-block，里面的序号与围栏的字归块的比法）、图与打印用的那一份不在这里看。
const SKIP = ['data-row', 'data-block', 'data-fig', 'data-print-of'];
function cells(tree, name, what, want, add) {
  const secs = sectionsOf(tree, name);
  if (secs.length !== 1) { add(`${what}（data-section="${name}"）${secs.length ? `出现了 ${secs.length} 处` : '不见了'}`); return null; }
  const got = new Map();
  const walk = (node) => {
    for (const c of node.children || []) {
      if (!c.tag || SKIP.some((a) => c.attrs[a] !== undefined)) continue;
      const f = c.attrs['data-k'];
      if (f !== undefined) got.set(f, got.has(f) ? `${got.get(f)} | ${textOf(c)}` : textOf(c));
      walk(c);
    }
  };
  walk(secs[0]);
  for (const [f, x] of Object.entries(want)) { const g = got.get(f) ?? NO_CELL, w = x ?? NO_CELL; if (g !== w) add(`${what}里${LABEL[f]}（data-k="${f}"）：${differ(g, w)}`); }
  const odd = [...got.keys()].filter((f) => !Object.hasOwn(want, f)).sort(cmp);
  if (odd.length) add(`${what}里有没列进核对的格子：${odd.map((f) => `data-k="${f}"`).join('、')}`);
  return secs[0];
}

// 份名（D 节，同 archDocs）、条目几条（D 节）、几章（同人读版需求规格的分章）——见文件头。
const nameOf = (d) => { const h = d.blocks.find((b) => isH(b, 1)); return (h && squash(plainMarks(red(h.text)))) || red(d.file).split('/').pop(); };
function entries(d) {
  const first = d.blocks.find((b) => isH(b, 1)), rest = d.blocks.filter((b) => isH(b) && b !== first);
  return rest.length ? rest.filter((b) => b.level === Math.max(...rest.map((x) => x.level))).length : 0;
}
const chapters = (d) => d.blocks.filter((b) => isH(b, 2)).length + (d.blocks.length && !isH(d.blocks[0], 2) ? 1 : 0);

// 规则与例外那一章：事实里那一章的锚点按先后取回需求规格的块，序号从 1 重编、父项跟着换（首页上那几块的 data-block 就是这样编的）。
function rulesSpec(spec, rules) {
  const by = new Map(spec.blocks.map((b) => [b.anchor, b])), list = rules.blocks.map((a) => by.get(a)), no = new Map(list.map((b, i) => [b.n, i + 1]));
  return { file: spec.file, blocks: list.map((b, i) => ({ ...b, n: i + 1, parent: b.parent == null ? null : (no.get(b.parent) ?? null) })) };
}
// 那一章在人读版需求规格上的地址：第 <章号> 个二级标题在 spec/s-<两位章号>.html 上那一块（data-anchor 是它隐去之后的锚点）的 id。
function chapterHref(rd, spec, rules) {
  const h = spec.blocks.filter((b) => isH(b, 2))[rules.chapter - 1], rel = `spec/s-${pad(rules.chapter)}.html`;
  const n = h && rd.html.includes(rel) ? findAll(rd.tree(rel), (x) => x.attrs['data-block'] !== undefined && x.attrs['data-anchor'] === red(h.anchor))[0] : null;
  return n ? `../${rel}#${n.attrs.id ?? ''}` : undefined;
}

// 各份零丢失（第 1 项）：area 是 biz 或 guide，what 是点名用的叫法。
function docsLoss(rd, docs, area, what, label, out) {
  docs.forEach((d, i) => {
    for (const p of specFacts(rd, d, label, { dir: `${area}/doc-${nn(i)}`, tag: ` · ${what} ${red(d.file)}` }).problems) out.push({ ...p, kind: p.kind.replace(/^spec-/, `${area}-`) });
  });
}
function onPage(rd, rel, kind, label, out, run) {
  const where = `${label}${rel}`;
  if (!rd.html.includes(rel)) { out.push({ kind, where, detail: '这一页不在：这一份的页面没出全，或者被删了' }); return; }
  run(rd.tree(rel), (detail) => out.push({ kind, where, detail }), where);
}
const entryRows = (docs, k) => docs.map((d, i) => ({ key: red(d.file), at: `「${red(d.file)}」`, k: { name: nameOf(d), link: `doc-${nn(i)}/index.html`, key: shown(d.file), ...k(d) } }));
const readLink = (x) => opt({ ...x.k, link: linkOf(x.node, 'name') });

// rd：核对器的目录读取器；facts：入口重新取的文档模型（带说明）；label：给人看的位置前缀。没有这一份的 summary 为 null。
export function bizFacts(rd, facts, label) {
  const b = facts.biz, problems = [];
  if (!b) return { problems, summary: null };
  docsLoss(rd, b.domainDocs, 'biz', '口径库', label, problems);
  const r = b.rules;
  onPage(rd, BIZ_HOME, 'biz-index', label, problems, (tree, add, where) => {
    noteRegions(tree, ['doc:biz'], facts.notes || {}, (kind, a, detail) => problems.push({ kind, where: `${where} · ${a}`, detail }));
    const sec = cells(tree, 'rules', '规则与例外那一句', r ? { chapter: `人读版需求规格第 ${pad(r.chapter)} 章` } : { none: facts.spec ? NO_RULES : NO_SPEC }, add);
    const got = sec && (linkOf(sec, 'chapter') ?? NO_CELL), want = (r && chapterHref(rd, facts.spec, r)) ?? NO_CELL;
    if (sec && got !== want) add(`规则与例外那一句里链回需求规格那一章的${LABEL.link}：${differ(got, want)}`);
    const src = r ? rulesSpec(facts.spec, r) : { file: facts.spec?.file ?? '', blocks: [] };
    for (const p of specFacts(rd, src, label, { dir: 'biz', tag: ' · 规则与例外', rels: [BIZ_HOME] }).problems) problems.push({ ...p, kind: p.kind.replace(/^spec-/, 'biz-rules-') });
    rows(tree, 'domain', '口径库各份的入口', ['name', 'link', 'key', 'entries'], entryRows(b.domainDocs, (d) => ({ entries: String(entries(d)) })), add, { read: readLink });
    cells(tree, 'domain', '口径库各份的入口', { none: b.domainDocs.length ? undefined : NO_DOMAIN }, add);
  });
  const rules = r ? r.blocks.length : 0;
  return { problems, summary: { rules, docs: b.domainDocs.length, blocks: rules + b.domainDocs.reduce((s, d) => s + d.blocks.length, 0) } };
}

export function guideFacts(rd, facts, label) {
  const g = facts.guide, problems = [];
  if (!g) return { problems, summary: null };
  docsLoss(rd, g.docs, 'guide', '上手文档', label, problems);
  onPage(rd, GUIDE_HOME, 'guide-index', label, problems, (tree, add, where) => {
    noteRegions(tree, ['doc:guide'], facts.notes || {}, (kind, a, detail) => problems.push({ kind, where: `${where} · ${a}`, detail }));
    if (g.noteVersion) cells(tree, 'version', '导读版本那一句', { version: g.noteVersion }, add);
    else if (sectionsOf(tree, 'version').length) add('导读版本那一句（data-section="version"）不该出现：还没有导读');
    rows(tree, 'runs', '核对单「照着跑过没有」', ['step', 'id', 'by', 'on', 'result', 'remark', 'changed', 'none'], g.runs.map((x) => {
      const l = x.latest, base = { step: STEP[x.step], id: x.step };
      return { key: x.step, at: `「${STEP[x.step] ?? x.step}」那一行`, k: opt(!l ? { ...base, none: NONE } : { ...base, by: shown(l.by), on: l.on, result: RESULT[l.result],
        remark: l.note == null ? undefined : shown(l.note), changed: l.guide != null && l.guide !== g.noteVersion ? squash(changed(red(l.guide))) : undefined }) };
    }), add);
    rows(tree, 'problems', '记录对不上的', ['where', 'problem'], g.problems.map((p, i) => ({ key: red(p.where), at: `第 ${i + 1} 条（${red(p.where)}）`, k: { where: shown(p.where), problem: shown(p.problem) } })),
      add, { expect: g.problems.length ? 1 : 0 });
    rows(tree, 'docs', '现成的上手文档', ['name', 'link', 'key', 'chapters'], entryRows(g.docs, (d) => ({ chapters: String(chapters(d)) })), add, { read: readLink });
    cells(tree, 'docs', '现成的上手文档', { none: g.docs.length ? undefined : NO_DOCS }, add);
  });
  return { problems, summary: { docs: g.docs.length, ran: g.runs.filter((x) => x.latest).length } };
}

// 摘要里那一句（E 节）：各自为 null 时那半句不出，两样都没有时一个字不多。
export const bizGuideLine = (b, g) => (b || g ? `；${[b && `业务入门 ${b.blocks} 块`, g && `上手指南核对单跑过 ${g.ran} 步`].filter(Boolean).join('、')}` : '');
