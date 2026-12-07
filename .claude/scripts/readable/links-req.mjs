// links-req.mjs —— 需求关联的取事实（第五期契约 docs/readable-spec/phase5-links-contract.md A、B 节；需求 REQ-DOC-005 的后一半；架构稿 ADR-4）。
// 为什么有它：接手的人从一条需求出发，要得到谁实现它、数据存哪、怎么验；连不上的明示「未关联」，不留空白。
// 需求到模块机械推不出（测试文件多数不在任何模块里，硬推出来的说不出依据），只认项目判断 map.json 的 reqLinks：AI 提议（proposed）、
// 人确认（confirmed），每条带一句依据与挂上去时那一块指纹的前 8 位；需求那一块改过（前 8 位对不上）的关联标「待复核」，不删。
// 关联错了比没有更糟：对不上的那一条整条不用、进 problems；其中指向不存在的东西（② 需求找不到、⑤ 模块找不到）另把 where 记进 dangling，
// 核对（E 节 link-dangling）单拿它们报；③ 挂在按位置起的锚点上的，指的那一块还在，同别的对不上的只上页面。
// 同 links-arch.mjs 只依赖文档模型、不读磁盘：reqLinks 由 notes.loadMap 原样交进来（不在那里查——
// 要对着需求规格的块与架构的模块查），需求规格、架构、测试设计的事实由入口 pipeline.mjs 交进来。输出按需求规格里的先后，两次逐字节相同。
import { EXCERPT_LEN, cmp } from './model.mjs';
import { REQ_FP_LEN, chapterNos, headSentence, plain, reqIdOf } from './model-spec.mjs';
import { cutWhole, sensitiveSpans } from './sensitive.mjs';

export const LABEL_MAX = 40; // B 节：不带编号的块，标签是头一句、最多 40 个字
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
// 说明里引写错的原值（A 节）：照 JSON 写，超过 80 个字的只引前 80 个字，截口不切开要隐去的字（同标签，见 labelOf），不加「…」。
const show = (v) => cutWhole(JSON.stringify(v ?? null), EXCERPT_LEN).text;

// 有这一份的条件（A 节）：配了需求规格、有架构这一份（模块不止零个，同 pipeline.mjs 的 hasArch），并且需求规格里有带编号的块、
// 或 map.json 里写了 reqLinks（写了而不是数组也算）。raw 是 map.json 里 reqLinks 的原样，没写是 undefined。
export const hasLinks = (spec, arch, raw) => spec != null && arch.modules.length > 0 && (raw !== undefined || spec.blocks.some((b) => reqIdOf(b.anchor) !== null));

// 按位置起的锚点（A 节 ③）：锚点里 spec:<这一块的章节路径> 后面紧跟的是 #（粗体词的那里是 /，带编号的是 req: 开头）。
// 不靠「末尾是 #数字」认：粗体词本身可以以 #数字 结尾；前言的章节路径是空的（spec:#1），同样成立。
// 为什么不能挂：前面插进一块，它就指到别的块上，挂着的关联悄悄换了主，指纹对不上也只显示「待复核」，看不出指的已经是另一条。
const bySeq = (b) => { const p = `spec:${b.path.join('/')}`; return b.anchor.startsWith(p) && b.anchor[p.length] === '#'; };

// 逐条校验（A 节）：按 ① 不是对象 → ② req 找不到 → ③ req 是按位置起的锚点 → ④ modules 不是非空数组 → ⑤ 有找不到的模块（点名第一个）
// → ⑥ 没写 basis → ⑦ status 认不出 → ⑧ 同一个 req 前面已经有一条用上了 的先后查，一条只记第一处。where 写 reqLinks[<序号>]，点得到字段的接 .字段名（同 runs.json）。
// blocks 是需求规格的块（锚点 → 块）。交回 {used: Map(锚点 → {at, modules, basis, status, fp}), problems: [{where, problem}], dangling: [② 与 ⑤ 那几条的 where，按出现的先后]}。
function check(raw, blocks, ids, statuses) {
  const used = new Map(), problems = [], dangling = [];
  const add = (where, problem, points = false) => { problems.push({ where, problem }); if (points) dangling.push(where); };
  if (raw === undefined) return { used, problems, dangling };
  if (!Array.isArray(raw)) { add('reqLinks', 'reqLinks 该是数组，整项没用'); return { used, problems, dangling }; }
  raw.forEach((x, i) => {
    const w = `reqLinks[${i}]`;
    if (!isObj(x)) return add(w, '该是对象，这一条没用');
    const b = typeof x.req === 'string' ? blocks.get(x.req) : undefined;
    if (!b) return add(`${w}.req`, `req 是 ${show(x.req)}，现行的需求规格里找不到这一块，这一条没用`, true);
    if (bySeq(b)) return add(`${w}.req`, `req 是 ${show(x.req)}，是按位置起的锚点，挂不住（前面插进一块它就指到别的块上）：给那一块加编号、或改成粗体词开头的条目再挂，这一条没用`);
    if (!Array.isArray(x.modules) || !x.modules.length) return add(`${w}.modules`, `modules 是 ${show(x.modules)}，该是模块 id 的数组、至少一个，这一条没用`);
    const k = x.modules.findIndex((m) => typeof m !== 'string' || !ids.has(m));
    if (k >= 0) return add(`${w}.modules`, `模块 ${show(x.modules[k])} 在架构这一份里找不到，这一条没用`, true);
    if (typeof x.basis !== 'string' || !x.basis.trim()) return add(`${w}.basis`, '没写 basis（一句话依据）：说不出依据的关联不用，这一条没用');
    if (!statuses.includes(x.status)) return add(`${w}.status`, `status 是 ${show(x.status)}，只认 ${statuses.join(' 或 ')}，这一条没用`);
    if (used.has(x.req)) return add(`${w}.req`, `需求 ${x.req} 前面的 reqLinks[${used.get(x.req).at}] 已经用上了，按先用上的那条算，这一条没用`);
    // 同一个模块写了两遍的按一个算（先后照写的），模块页上与数据存哪都不重复。
    used.set(x.req, { at: i, modules: [...new Set(x.modules)], basis: x.basis, status: x.status, fp: x.fp });
  });
  return { used, problems, dangling };
}

// 标签（B 节）：带编号的是编号；其余是头一句——行内记号去掉之后显示的字，到第一个 。！？!?（连它）或换行为止，超过 40 个字的截到 40 个字、末尾加「…」。
// 两个截口都不切开要隐去的字，段在整块显示的字上认（sensitive.mjs 的 sensitiveSpans），不在截过的句子上认：先截后隐去，截剩的半截地址或口令
// 页面上认不出、原样露出去，落盘前的兜底与 check 也都认不出。头一句的句末落在要隐去的一段里面的不算句末、接着往后找——口令里常带 !、?，
// 句末停在那里就把口令切成两截（5.5 复核实测：://root:Root! 与 token=abc? 上了需求关联页与模块页）；40 个字的截口落在一段中间的挪到这一段的前面（cutWhole，5.5 审查实测：截在内网地址中间）。
function labelOf(b) {
  const id = reqIdOf(b.anchor);
  if (id !== null) return id;
  const text = plain(b.text), spans = sensitiveSpans(text);
  const c = cutWhole(headSentence(text, (i) => spans.some(([s, e]) => s <= i && i < e)), LABEL_MAX, spans);
  return c.cut ? `${c.text}…` : c.text;
}

// spec：需求规格的事实；arch：links-arch.mjs 汇总好的架构；tests：测试设计的事实（没有是 null）；raw：map.json 的 reqLinks 原样；statuses：notes.mjs 的 STATUSES。
// 交回 null（没有这一份），或 {items, problems, dangling}：items 每条要列的需求一项——所有带编号的块，加上有用上的关联的其余块（对不上的不算）。
export function buildLinks(spec, arch, tests, raw, statuses) {
  if (!hasLinks(spec, arch, raw)) return null;
  const mods = new Map(arch.modules.map((m) => [m.id, m]));
  const { used, problems, dangling } = check(raw, new Map(spec.blocks.map((b) => [b.anchor, b])), new Set(mods.keys()), statuses);
  // 怎么验：测试设计需求表里提到这个编号的测试文件个数，编号逐字比；取自测试设计的 byReq，不另扫。
  const chapter = chapterNos(spec.blocks), mention = tests && new Map(tests.byReq.map((r) => [r.id, r.files.length]));
  const items = [];
  spec.blocks.forEach((b, k) => {
    const id = reqIdOf(b.anchor), u = used.get(b.anchor);
    if (id === null && !u) return;
    // 数据存哪：这些模块写或读的表，去重，排法同模块页上的表（render/arch-module.mjs：读与写并起来按码元排）。
    const tables = u ? [...new Set(u.modules.flatMap((m) => [...mods.get(m).tables.reads, ...mods.get(m).tables.writes]))].sort(cmp) : [];
    items.push({
      req: b.anchor, label: labelOf(b), chapter: chapter[k], modules: u ? u.modules : [], basis: u ? u.basis : null, status: u ? u.status : null,
      // fp 与这一块现在指纹的前 8 位逐字相同才算现行；不同、没写、不是字符串的都是待复核（A 节）。
      state: !u ? 'unlinked' : u.fp === b.fingerprint.slice(0, REQ_FP_LEN) ? 'current' : 'review',
      tables, tests: id === null || !mention ? null : mention.get(id) ?? 0,
    });
  });
  return { items, problems, dangling };
}

// 架构的每个模块多的 reqs（B 节）：挂了它的需求，按需求规格里的先后；没有的是空数组。
export const moduleReqs = (links, id) => links.items.filter((x) => x.modules.includes(id)).map((x) => ({ req: x.req, label: x.label, status: x.status, state: x.state }));
