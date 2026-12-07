// notes-links.mjs —— 需求关联在 pending 里的那一项（第五期契约 docs/readable-spec/phase5-links-contract.md C 节）。
// 不加导读：关联本身就是项目判断（map.json 的 reqLinks），pending 只把要看的列出来——没关联的带编号需求、需求改过而待复核的关联；
// 不带编号而没关联的不列（老规格里那几十条粗体词开头的条目不逼着一条条挂）。照 notes-test.mjs 的样子接在 pendingList 拼好的结果后面。
// 每条给块的原文（先隐去、再截到 300 个字）、所在的章、现在指纹的前 8 位（照抄进 reqLinks 的 fp）；架构的全部模块整份给一次，
// 头一句取模块说明的，没有说明的取第一个带文件头说明的文件的（取法同架构待办的上下文，notes-arch.mjs 的 firstSentence）。
// 取自来源与说明的字都先过隐去：上下文会被贴进派单与日志。没有需求关联这一份（事实里 links 为 null）时原样交回，pending 的输出一个字节不多。
import { moduleAnchor } from './model.mjs';
import { REQ_FP_LEN } from './model-spec.mjs';
import { firstSentence } from './notes-arch.mjs';
import { redact } from './sensitive.mjs';

export const LINK_TEXT_MAX = 300; // C 节：块的原文截到 300 个字
export const LINK_ENTRY_BUDGET = 4096; // C 节：每条 4KB 以内
const red = (s) => redact(String(s)).text;
const bytes = (v) => Buffer.byteLength(JSON.stringify(v));

// 每条 4KB 以内：过了从 key 那一格的末尾一个字一个字地截，截到放得下为止（JSON 里一个字转义之后的字节数与前后无关，按它扣，不每截一个字重算整条）。
function fit(entry, key) {
  let over = bytes(entry) - LINK_ENTRY_BUDGET;
  if (over <= 0 || typeof entry[key] !== 'string') return entry;
  const cs = Array.from(entry[key]);
  while (over > 0 && cs.length) over -= bytes(cs.pop()) - 2;
  return { ...entry, [key]: cs.join('') };
}

// r 是 pendingList 拼好的结果；model.links 为 null（没有需求关联这一份）时原样交回。有这一份时 summary 多一个数 links（要看的条数），
// 结果末尾多一项 links：没有要看的为 null，有的话 {items: [{req, state（unlinked｜review）, chapter, text, fp}], modules: [{id, title, lead}]}，items 按需求规格里的先后。
export function withLinksPending(r, model) {
  const l = model.links;
  if (!l) return r;
  const block = new Map(model.spec.blocks.map((b) => [b.anchor, b]));
  const items = l.items.filter((x) => x.state === 'unlinked' || x.state === 'review').map((x) => {
    const b = block.get(x.req);
    return fit({ req: red(x.req), state: x.state, chapter: x.chapter, text: Array.from(red(b.text)).slice(0, LINK_TEXT_MAX).join(''), fp: b.fingerprint.slice(0, REQ_FP_LEN) }, 'text');
  });
  const notes = model.notes ?? {}, byPath = new Map(model.code.files.map((f) => [f.path, f]));
  // 模块的头一句：模块说明（module:<id> 那段；待更新的也算，它仍是这个模块的说明）的头一句；没有说明的取按路径排第一个
  // 有文件头说明的文件、它文件头说明的头一句；都没有为 null。firstSentence 里已过隐去。
  const lead = (m) => {
    const n = notes[moduleAnchor(m.id)];
    if (n) return firstSentence(n.text);
    for (const f of m.files) { const h = firstSentence(byPath.get(f)?.head ?? null); if (h) return h; }
    return null;
  };
  const links = items.length ? { items, modules: model.arch.modules.map((m) => fit({ id: red(m.id), title: m.title == null ? null : red(m.title), lead: lead(m) }, 'title')) } : null;
  return { ...r, summary: { ...r.summary, links: items.length }, links };
}
