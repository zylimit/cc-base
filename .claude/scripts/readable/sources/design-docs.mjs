// design-docs.mjs —— 算法设计的取事实：把项目根 docs/design/ 下直接放着的设计详述读成事实
// （第五期契约 docs/readable-spec/phase5-design-contract.md A、B 两节；规格 REQ-DOC-003；架构稿 §8「算法规则从哪来」）。
// 为什么有它：接手的人说「没有算法设计」。规则只从设计详述里投影——没有设计详述的模块照实记成没有，
// 不让谁把从代码猜出的规则写进文档：推断不许冒充事实，也不许与设计详述形成两份真相。
// 每一份出两样：原文切成块（与需求规格同一套切法、同一道还原自检，在 md-blocks.mjs），与规则的清单（编号、标题、行号、
// 「代码」「常量」两个字段的原文、标了它的测试、取代记录、结构缺口）。规则怎么认不在这里写：与 design-trace.mjs 共用
// .claude/scripts/lib/design-rules.mjs，同一口径只留一份实现。常量值对不对这里不比，那是 design-trace 的事。
// 结构缺口里也有数据结构表的代码位置对不上的那几句（契约 H 节，#156）：查文件要项目根，由这里交给 structureGaps，
// 与 design-trace 同一句、同一先后；首页的结构缺口一段与 check 照原样走 gaps，不另加标记。
// 位置是框架定的，不进配置；配置的 ignore 命中的不算（判断由入口交进来，这里不认通配的写法）。只读，不改设计详述。
// 项目没有设计详述时什么都不扫，交回两个空数组。输出排好序，同一份来源两次逐字节相同。
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { cmp } from '../model.mjs';
import { chunk, SpecLoss } from './md-blocks.mjs';
import { globToRe, listDesignDocs, listFiles, parseText, scanTags, structureGaps } from '../../lib/design-rules.mjs';

const DIR = 'docs/design';
const NONE = { designDocs: [], designOrphanTags: [], covers: () => [] };

// 按严格的 UTF-8 解，同需求规格：坏字节默认会被换成替换符，那就是悄悄丢了字，宁可报错（入口给退出码 3）。
function read(root, rel) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(join(root, rel))); }
  catch (e) { if (e instanceof TypeError) throw new SpecLoss(`设计详述 ${rel} 不是合法的 UTF-8，不切块（${e.message}）`); throw e; }
}

// 标签的出处「路径:行号」拆回两样；路径里可以有冒号，行号在最后一个冒号后面。
function at(where) {
  const k = where.lastIndexOf(':');
  return { file: where.slice(0, k), line: Number(where.slice(k + 1)) };
}
const byPlace = (a, b) => cmp(a.file, b.file) || a.line - b.line || cmp(a.id ?? '', b.id ?? '');
// 同一行把同一个编号标了两遍的只算一处。
function uniq(list) {
  const seen = new Set();
  return list.filter((x) => { const k = `${x.id ?? ''}\0${x.file}\0${x.line}`; return !seen.has(k) && seen.add(k); });
}

// ignored(rel)：这个相对路径是不是被配置的 ignore 命中了。
// 交回 designDocs、designOrphanTags（契约 B 节的形状），与 covers(files)：这批文件落进了哪几份设计详述的代码范围
// （[{ file, files }]，files 是落进去的文件个数，按文件名排）——入口拿它给每个模块记 designDocs。只落进一个文件也算「有」，
// 所以把个数一起交出去：页面要照实写「几个文件里几个在范围内」，不让读的人当成这个模块的规则都成文了。
export function extract(root, ignored) {
  const all = listDesignDocs(root).map((n) => `${DIR}/${n}`).filter((rel) => statSync(join(root, rel)).isFile());
  const rels = all.filter((rel) => !ignored(rel));
  if (!rels.length) return NONE;
  // 项目的文件清单与测试标签：与 design-trace 同一次遍历的口径（配置的 ignore 不管这里，不然两边数出来的测试不一样）。
  const files = listFiles(root), tags = scanTags(root, files).tags.map((t) => ({ id: t.id, ...at(t.where) }));
  const parsed = rels.map((rel) => {
    const src = read(root, rel);
    return { rel, cut: chunk(src, `设计详述 ${rel} `, null), d: parseText(src, rel) };
  });
  // 两份设计详述的现行规则撞了同一个编号：标了它的测试两边都算「守着」，分不清守的是哪一份，design-trace 也不报——
  // 两份各记一条，照规则在这一份里的先后；撞三份的对另外每一份各一条，按路径排。取代记录里的编号不算撞。
  const clash = (rel, d) => d.rules.flatMap((r) => parsed.filter((p) => p.rel !== rel && p.d.current.has(r.id))
    .map((p) => `编号 ${r.id} 在 ${p.rel} 里也有，分不清测试守的是哪一份`));
  const designDocs = parsed.map(({ rel, cut, d }) => {
    const h1 = cut.blocks.find((b) => b.kind === 'heading' && b.level === 1);
    return {
      file: rel,
      name: (h1 && h1.text.trim()) || rel.slice(DIR.length + 1),
      scope: d.scope,
      rules: d.rules.map((r) => ({ id: r.id, title: r.title, line: r.line, code: r.code, constants: r.constants,
        tests: uniq(tags.filter((t) => t.id === r.id).map((t) => ({ file: t.file, line: t.line }))).sort(byPlace) })),
      superseded: d.supersededList,
      gaps: [...structureGaps(d, files, root).map((g) => g.detail), ...clash(rel, d)],
      blocks: cut.blocks,
      sections: cut.sections,
    };
  });
  const current = new Set(parsed.flatMap((p) => [...p.d.current.keys()])), gone = new Set(parsed.flatMap((p) => [...p.d.superseded.keys()]));
  // 被 ignore 排掉的那几份只取编号（现行的与取代记录里的），别的都不用：测试标了它们的照样进对不上的标签，带 excluded——
  // 页面不能说「哪里都没有」，docs/design/ 里明明有，读的人一搜就对不上。只为认编号，不切块，也就不按严格的 UTF-8 拦。
  const out = new Set(all.filter((rel) => ignored(rel)).flatMap((rel) => {
    const d = parseText(readFileSync(join(root, rel), 'utf8'), rel);
    return [...d.current.keys(), ...d.superseded.keys()];
  }));
  const designOrphanTags = uniq(tags.filter((t) => !current.has(t.id))).sort(byPlace)
    .map((t) => ({ id: t.id, file: t.file, line: t.line, superseded: gone.has(t.id), excluded: out.has(t.id) }));
  const scopes = parsed.map((p) => ({ rel: p.rel, res: p.d.globs.map(globToRe) }));
  const covers = (list) => scopes.map((s) => ({ file: s.rel, files: list.filter((f) => s.res.some((re) => re.test(f))).length })).filter((x) => x.files);
  return { designDocs, designOrphanTags, covers };
}
