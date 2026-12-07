// notes-biz-guide.mjs —— 业务入门与上手指南的说明：导读 doc:biz、doc:guide 绑定的来源切片、pending 给的上下文、上手导读的版本
// （第五期契约 docs/readable-spec/phase5-biz-guide-contract.md C、D 节；规格 REQ-DOC-010、REQ-DOC-009）。runs.json 的读与校验在 guide-runs.mjs。
// 照 notes-test.mjs 的样子走第一期同一条路（notes.mjs 的 anchorIndex / bindNotes / putNotes / pendingList），这里只放这两种锚点的切片与上下文。
// 什么时候算过期：doc:biz 只看规则与例外各块的锚点、口径库各份的路径与各级标题的原文（按出现先后），不看正文——改一条口径的措辞不标「待更新」，
// 加一条、改标题才标；doc:guide 看上手文档各份的块指纹、测试设计各层的 id 与怎么跑（有测试设计这一份时）、配置的 codeRoots 与根目录下的构建与依赖文件名
// （只看名字、不看内容，表外的不算：换了包管理器、加了 Dockerfile，导读里的命令可能就不对了，要标「待更新」）。
// 事实里 biz、guide 为 null 就没有对应的锚点，pending 的结果也一个键都不多，与之前逐字节相同（2026-12-07 第五期 Task 5.4）。
import { docAnchor, excerpt, fingerprint } from './model.mjs';
import { fileFor } from './notes-store.mjs';
import { redact } from './sensitive.mjs';

export const BIZ_DOC = 'biz'; // 锚点 doc:biz，同 doc:db、doc:test 落在 notes/doc/ 下
export const GUIDE_DOC = 'guide'; // 锚点 doc:guide
export const INTRO_CONTEXT_BUDGET = 4096; // C 节：pending --json 给它们的上下文各 4KB 以内
export const NOTE_VERSION_LEN = 8; // D 节：导读版本是导读正文指纹的前 8 位

// 一份切好块的 Markdown 的各级标题：原文，按出现先后。
const heads = (d) => d.blocks.filter((b) => b.kind === 'heading').map((b) => b.text);
const bizSlice = (biz) => ({ rules: biz.rules && biz.rules.blocks, domain: biz.domainDocs.map((d) => ({ file: d.file, heads: heads(d) })) });
const guideSlice = (guide, tests) => ({
  docs: guide.docs.map((d) => ({ file: d.file, blocks: d.blocks.map((b) => b.fingerprint) })),
  layers: tests ? tests.layers.map((l) => ({ id: l.id, run: l.run })) : null, codeRoots: guide.codeRoots, buildFiles: guide.buildFiles,
});

// 往 anchorIndex 里加 doc:biz、doc:guide；事实里哪一样为 null 就不加哪一个。
export function bizGuideAnchors(model, idx) {
  if (model.biz) idx.set(docAnchor(BIZ_DOC), { fp: fingerprint(bizSlice(model.biz)), file: fileFor('doc', BIZ_DOC) });
  if (model.guide) idx.set(docAnchor(GUIDE_DOC), { fp: fingerprint(guideSlice(model.guide, model.tests)), file: fileFor('doc', GUIDE_DOC) });
}

// 上手导读的版本（D 节）：doc:guide 说明正文的指纹前 8 位，草稿与已抽审一样算；没写这段说明是 null。notes 是 bindNotes 交回的那一份。
export function guideVersion(notes) {
  const n = notes[docAnchor(GUIDE_DOC)];
  return n ? fingerprint(n.text).slice(0, NOTE_VERSION_LEN) : null;
}

const bytes = (v) => Buffer.byteLength(JSON.stringify(v));
const red = (s) => (s == null ? null : redact(String(s)).text);
const firstSentence = (s) => /^[^\n。！？!?]*[。！？!?]?/u.exec(s)[0]; // 头一句：到第一个 。！？!?（连它）或换行为止

// 过了 4KB 从最长的那张清单末尾一个个截，截了几个按清单的名字记在 omitted 里，不悄悄少（同 notes-test.mjs 的 testContext）。
// lists() 交回 [[名字, 数组], …]，每截一个重取一次；清单全截空了还过，就照实交出去，contextBytes 看得见。
function fit(ctx, lists) {
  while (bytes(ctx) > INTRO_CONTEXT_BUDGET) {
    const top = lists().reduce((b, x) => (x[1].length > (b ? b[1].length : 0) ? x : b), null);
    if (!top) break;
    top[1].pop();
    ctx.omitted[top[0]] = (ctx.omitted[top[0]] ?? 0) + 1;
  }
  return ctx;
}

// 上下文会被贴进派单与日志，取自来源的字（锚点、头一句、路径、标题、命令）都先过隐去（C 节）。
// doc:biz：规则与例外各块的锚点与头一句（先隐去，再取头一句，再按摘录的长度截），口径库各份的路径与各级标题。
function bizContext({ biz, spec }) {
  const block = new Map(spec ? spec.blocks.map((b) => [b.anchor, b]) : []);
  const ctx = {
    rules: biz.rules && biz.rules.blocks.map((a) => ({ anchor: red(a), lead: excerpt(firstSentence(red(block.get(a).text))) })),
    domainDocs: biz.domainDocs.map((d) => ({ file: red(d.file), heads: heads(d).map(red) })),
    omitted: {},
  };
  return fit(ctx, () => [['rules', ctx.rules ?? []], ['domainDocs', ctx.domainDocs], ...ctx.domainDocs.map((d) => ['heads', d.heads])]);
}

// doc:guide：上手文档各份的路径与章节标题、测试设计各层的 id 与怎么跑（没有测试设计是 null）、codeRoots、根目录下的构建与依赖文件名。
function guideContext({ guide, tests }) {
  const ctx = {
    docs: guide.docs.map((d) => ({ file: red(d.file), heads: heads(d).map(red) })),
    layers: tests ? tests.layers.map((l) => ({ id: l.id, run: red(l.run) })) : null,
    codeRoots: guide.codeRoots.map(red), buildFiles: guide.buildFiles.map(red), omitted: {},
  };
  return fit(ctx, () => [['docs', ctx.docs], ...ctx.docs.map((d) => ['heads', d.heads]), ['layers', ctx.layers ?? []], ['codeRoots', ctx.codeRoots], ['buildFiles', ctx.buildFiles]]);
}

// pending 里这两样（C 节）：没写或过期时各列一项，带上下文；写了又是现行的是 null。事实里为 null 的那一样一个键都不多。
// r 是 pendingList 拼好的结果（已带 testDoc）：补 summary 的待更新段数与 bizDoc / guideDoc 两个布尔，再挂上 bizDoc / guideDoc，形状同 testDoc。
// stored：侧车；stale(a)：过期时给 {anchor, text}，否则 null（同 withTestPending）。
export function withBizGuidePending(r, model, stored, stale) {
  let out = r;
  for (const [key, doc, context] of [['bizDoc', BIZ_DOC, model.biz && (() => bizContext(model))], ['guideDoc', GUIDE_DOC, model.guide && (() => guideContext(model))]]) {
    if (!context) continue;
    const a = docAnchor(doc), st = stale(a), missing = !stored.has(a);
    const ctx = missing || st ? context() : null;
    const item = ctx && { anchor: a, missing, stale: st, context: ctx, contextBytes: bytes(ctx) };
    out = { ...out, summary: { ...out.summary, stale: out.summary.stale + (st ? 1 : 0), [key]: item !== null }, [key]: item };
  }
  return out;
}
