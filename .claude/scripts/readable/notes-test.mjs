// notes-test.mjs —— 测试设计这一份的说明：导读 doc:test、它绑定的来源切片、pending 给的上下文（第五期测试契约 C 节）；
// map.json 里 testLayers 的读与校验在 test-map.mjs，这里一并转出，notes.mjs 只引这一个文件。
// 照 notes-arch.mjs 的样子走第一期同一条路（notes.mjs 的 anchorIndex / bindNotes / putNotes / pendingList），这里只放这一种锚点的切片与上下文。
// 什么时候算过期：只看层的清单（每层的 id、标题、怎么跑）。文件数与用例数不进切片——每加一个用例导读就标「待更新」，写的人很快就不理它了。
// 没有测试设计这一份（一个测试文件都没有）就没有这个锚点，pending 的结果也一个键都不多，与之前逐字节相同（2026-12-07 第五期 Task 5.3）。
import { docAnchor, fingerprint } from './model.mjs';
import { fileFor } from './notes-store.mjs';
import { redact } from './sensitive.mjs';

export { readTestMap } from './test-map.mjs';
export const TEST_DOC = 'test'; // 锚点 doc:test，同 doc:db、doc:arch 落在 notes/doc/ 下
export const TEST_CONTEXT_BUDGET = 4096; // C 节：pending --json 给它的上下文共 4KB 以内
export const TEST_TOP_FILES = 5; // C 节：每层最多列 5 个文件路径

// doc:test：各层的 id、标题、怎么跑，按事实里层的先后——项目判断里的先后就是「先跑哪一层」，换了先后导读要重看。
const testSlice = (layers) => ({ layers: layers.map((l) => ({ id: l.id, title: l.title, run: l.run })) });

// 往 anchorIndex 里加 doc:test；tests 为 null（没有测试文件）就不加。
export function testAnchors(tests, idx) {
  if (!tests) return;
  idx.set(docAnchor(TEST_DOC), { fp: fingerprint(testSlice(tests.layers)), file: fileFor('doc', TEST_DOC) });
}

const bytes = (v) => Buffer.byteLength(JSON.stringify(v));
const red = (s) => (s == null ? null : redact(String(s)).text);

// 上下文会被贴进派单与日志，取自来源的字（层的标题、命令、文件路径）都先过隐去（C 节）。每层的文件按路径取前 5 个；
// 过了 4KB 先从列得最多的那层末尾一个个截文件，截光了还过就从末尾截层，截了几个记在 omitted 里，不悄悄少。
function testContext(tests) {
  const ctx = {
    layers: tests.layers.map((l) => ({ id: l.id, title: red(l.title), run: red(l.run), files: l.files, cases: l.cases, unread: l.unread,
      paths: tests.files.filter((f) => f.layer === l.id).slice(0, TEST_TOP_FILES).map((f) => red(f.file)) })),
    omitted: {},
  };
  while (bytes(ctx) > TEST_CONTEXT_BUDGET && ctx.layers.length) {
    const most = ctx.layers.reduce((b, x) => (x.paths.length > (b ? b.paths.length : 0) ? x : b), null);
    const k = most ? 'paths' : 'layers';
    (most ? most.paths : ctx.layers).pop();
    ctx.omitted[k] = (ctx.omitted[k] ?? 0) + 1;
  }
  return ctx;
}

// pending 里测试设计的那一项（C 节）：doc:test 没写或过期时列出来，带上下文；写了又是现行的是 null。
// r 是 pendingList 拼好的结果：没有测试设计这一份时原样交回；有的话补 summary 的待更新段数与 testDoc，再挂上 testDoc。
// stored：侧车；stale(a)：过期时给 {anchor, text}，否则 null（同 pendingArch）。
export function withTestPending(r, model, stored, stale) {
  if (!model.tests) return r;
  const a = docAnchor(TEST_DOC), st = stale(a), missing = !stored.has(a);
  const context = missing || st ? testContext(model.tests) : null;
  const testDoc = context && { anchor: a, missing, stale: st, context, contextBytes: bytes(context) };
  return { ...r, summary: { ...r.summary, stale: r.summary.stale + (st ? 1 : 0), testDoc: testDoc !== null }, testDoc };
}
