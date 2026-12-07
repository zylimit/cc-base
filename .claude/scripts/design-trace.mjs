#!/usr/bin/env node
// design-trace.mjs — 设计详述的规则 ↔ 测试 ↔ 常量双向核对（契约见 .claude/rules/design-detail.md）。
// 用法： node .claude/scripts/design-trace.mjs [--root <目录>] [--json]   默认 root 为当前目录
// 读 <root>/docs/design/*.md 的现行规则编号、代码范围、常量表与数据结构表，扫测试文件里的 `# rule: A, B` /
// `// rule: A, B` 标签，报四类缺口：① 文档有编号、没有测试标它；② 测试标了编号、文档现行规则里
// 没有（标的是已取代编号会注明）；③ 常量表的值与代码同名常量对不上（文件不在 / 找不到定义 /
// 定义不唯一也算）；④ 结构缺口（规则标题解析不出编号、一条现行规则都没有、没有代码范围行、
// 某条通配匹配 0 个文件、数据结构表的代码位置没写 / 文件不在 / 文件里找不到那个名字）。
// 只认测试文件里的标签，非测试文件里的标签只在末尾提示、不算数。数据结构表那几句是第五期契约 H 节（#156）
// 加的，接在原有结构缺口之后；没有这张表的设计详述，输出与退出码与加之前逐字节相同。
// 没有 docs/design/ 或里面没有 .md → 打印「没有设计详述，跳过」。
// 退出码：0 无缺口或跳过 / 1 有缺口 / 2 参数用法错 / 3 脚本内部错误（别和「有缺口」撞号）。
// 只依赖 node 内置模块、不 import .claude/harness——引擎坏了这道闸也要能跑。

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { listDesignDocs, parseDoc, structureGaps, listFiles, scanTags } from './lib/design-rules.mjs';

function usage(msg) {
  process.stderr.write(`design-trace: ${msg}\n用法：node .claude/scripts/design-trace.mjs [--root <目录>] [--json]\n`);
  process.exit(2);
}

function parseArgs(argv) {
  const o = { root: '.', json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') o.json = true;
    else if (a === '--root') {
      const v = argv[++i];
      if (v === undefined || v.startsWith('--')) usage('--root 缺值');
      o.root = v;
    } else usage(`未知参数：${a}`);
  }
  return o;
}

// 设计详述的解析、文件遍历与测试标签的扫描在 lib/design-rules.mjs（人读文档的生成器也引它，同一口径只留一份）；这里只留常量比对与主流程。

// ---------------------------------------------------------------------------
// 常量比对：跳过注释与文档字符串，取值截到第一个顶层 ; 或行尾注释，同名多处定义算缺口
// ---------------------------------------------------------------------------

/** Python：按行顺序维护「是否在三引号串内」，开闭配对（同一行成对出现不改变状态），串内文字抹掉，# 注释截掉。 */
function stripPy(t) {
  let inTri = '';
  return t.split('\n').map((l) => {
    let out = '';
    for (let i = 0; i < l.length; i++) {
      if (inTri) {
        if (l.startsWith(inTri, i)) { inTri = ''; i += 2; }
        continue;
      }
      const tri = l.startsWith('"""', i) ? '"""' : l.startsWith("'''", i) ? "'''" : '';
      if (tri) { inTri = tri; i += 2; continue; }
      const c = l[i];
      if (c === '#') break;
      if (c === '"' || c === "'") {   // 单行字符串原样保留，跳到收尾引号
        let j = i + 1;
        while (j < l.length && l[j] !== c) j += l[j] === '\\' ? 2 : 1;
        out += l.slice(i, j + 1);
        i = j;
        continue;
      }
      out += c;
    }
    return out;
  });
}

/** 抹掉注释行与块注释 / 文档字符串（保留换行，行号不变）。 */
function stripComments(text, ext) {
  const blank = (s) => s.replace(/[^\n]/g, '');
  let t = text.replace(/\r\n?/g, '\n');
  if (ext === '.py') return stripPy(t);
  if (ext !== '.sh' && ext !== '.ps1' && ext !== '.rb') t = t.replace(/\/\*[\s\S]*?\*\//g, blank);
  return t.split('\n').map((l) => (/^\s*(?:#|\/\/|\*)/.test(l) ? '' : l));
}

/** 截取赋值右值：到第一个引号外的 ; 或 // 或（空白前导的）# 为止。 */
function cutValue(rest, ext) {
  let q = '';
  for (let i = 0; i < rest.length; i++) {
    const c = rest[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = ''; continue; }
    if (c === '"' || c === "'" || c === '`') q = c;
    else if (c === ';') return rest.slice(0, i);
    else if (c === '/' && rest[i + 1] === '/') return rest.slice(0, i);
    else if (c === '#' && (ext === '.py' || ext === '.sh' || ext === '.rb') && (i === 0 || /\s/.test(rest[i - 1]))) return rest.slice(0, i);
  }
  return rest;
}

function findDefinitions(text, name, ext) {
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // 覆盖：NAME = v / NAME: T = v / const|let|var|export const NAME = v / final static … NAME = v / NAME := v
  const re = new RegExp(`(?:^|[^\\w$.])${esc}\\s*(?::\\s*[^=\\n]+?)?\\s*:?=(?!=)\\s*(.*)$`);
  const hits = [];
  stripComments(text, ext).forEach((l, i) => {
    const m = re.exec(l);
    if (m) hits.push({ line: i + 1, raw: cutValue(m[1], ext).trim() });
  });
  return hits;
}

function normValue(v) {
  let s = v.trim().replace(/[;,]+$/, '').trim();
  const q = /^(["'`])(.*)\1$/.exec(s);
  if (q) s = q[2];
  return s;
}

function asNumber(s) {
  const t = s.replace(/_/g, '');
  if (/^[+-]?0[xX][0-9a-fA-F]+[lLuU]*$/.test(t)) return Number(t.replace(/[lLuU]+$/, ''));
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)[lLfFdD]*$/.exec(t);
  return m ? Number(m[1]) : null;
}

function sameValue(a, b) {
  const x = normValue(a);
  const y = normValue(b);
  const nx = asNumber(x);
  const ny = asNumber(y);
  return nx !== null && ny !== null ? nx === ny : x === y;
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------

function run() {
  const opt = parseArgs(process.argv.slice(2));
  const root = path.resolve(opt.root);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) usage(`--root 目录不存在：${opt.root}`);

  const dir = path.join(root, 'docs', 'design');
  const names = listDesignDocs(root);
  if (names.length === 0) {
    if (opt.json) process.stdout.write(JSON.stringify({ gaps: [], summary: { total: 0, skipped: true } }) + '\n');
    else process.stdout.write('没有设计详述，跳过\n');
    return 0;
  }

  const docs = names.map((n) => parseDoc(path.join(dir, n), `docs/design/${n}`));
  const files = listFiles(root);
  const { tags, stray } = scanTags(root, files);
  const tagged = new Set(tags.map((t) => t.id));
  const gaps = [];
  const gap = (kind, doc, id, where, detail) => gaps.push({ kind, doc, id, where, detail });

  for (const d of docs) {
    // ④ 结构：规则标题、零规则、代码范围、数据结构表的代码位置（查文件要项目根）
    for (const g of structureGaps(d, files, root)) gap('structure', d.rel, g.id, g.where, g.detail);
    // ① 文档现行编号没有测试标它
    for (const [id, line] of d.current) {
      if (!tagged.has(id)) gap('no-test', d.rel, id, `${d.rel}:${line}`, `规则 ${id} 没有任何测试用 rule 标签标它`);
    }
  }
  // ② 测试标的编号现行规则里没有
  const currentAll = new Set(docs.flatMap((d) => [...d.current.keys()]));
  const supAll = new Map();
  for (const d of docs) for (const [id, by] of d.superseded) if (!supAll.has(id)) supAll.set(id, by);
  for (const t of tags) {
    if (currentAll.has(t.id)) continue;
    const doc = docs.find((d) => d.superseded.has(t.id));
    const detail = supAll.has(t.id)
      ? `测试标的 ${t.id} 已被${supAll.get(t.id) ? ` ${supAll.get(t.id)} ` : ''}取代，现行规则里没有，请改标新编号`
      : `测试标的 ${t.id} 在设计详述现行规则里不存在`;
    gap('no-rule', doc ? doc.rel : '', t.id, t.where, detail);
  }
  // ③ 常量表与代码比对
  let constCount = 0;
  for (const d of docs) {
    for (const c of d.consts) {
      if (!c.name) continue;
      constCount++;
      const where = `${d.rel}:${c.line}`;
      const file = path.join(root, c.where);
      if (!c.where || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        gap('const-mismatch', d.rel, c.name, where, `常量 ${c.name}：代码位置 ${c.where || '（空）'} 不存在`);
        continue;
      }
      const hits = findDefinitions(fs.readFileSync(file, 'utf8'), c.name, path.extname(file));
      if (hits.length === 0) gap('const-mismatch', d.rel, c.name, where, `常量 ${c.name}：在 ${c.where} 里找不到定义`);
      else if (hits.length > 1) gap('const-mismatch', d.rel, c.name, where, `常量 ${c.name}：定义不唯一，${c.where} 第 ${hits.map((h) => h.line).join('、')} 行都有赋值`);
      else if (!sameValue(c.value, hits[0].raw)) gap('const-mismatch', d.rel, c.name, where, `常量 ${c.name}：文档值 ${c.value}，代码值 ${normValue(hits[0].raw)}（${c.where}:${hits[0].line}）`);
    }
  }

  const n = (k) => gaps.filter((g) => g.kind === k).length;
  const ruleCount = docs.reduce((a, d) => a + d.current.size, 0);
  const summary = { total: gaps.length, noTest: n('no-test'), noRule: n('no-rule'), constMismatch: n('const-mismatch'),
    structure: n('structure'), rules: ruleCount, tags: tags.length, consts: constCount };
  if (opt.json) {
    process.stdout.write(JSON.stringify({ gaps, summary, hints: stray }, null, 2) + '\n');
  } else {
    const label = { 'no-test': '无测试', 'no-rule': '编号不存在', 'const-mismatch': '常量不一致', structure: '结构' };
    for (const g of gaps) process.stdout.write(`[${label[g.kind]}] ${g.where}  ${g.detail}${g.doc && g.kind === 'no-rule' ? `（设计详述 ${g.doc}）` : ''}\n`);
    if (stray.length) process.stdout.write(`提示：非测试文件里的标签不算数：${stray.map((s) => `${s.where}（${s.id}）`).join('、')}\n`);
    process.stdout.write(`规则 ${ruleCount} 条 / 测试标签 ${tags.length} 个 / 常量 ${constCount} 个\n`);
    process.stdout.write(`缺口 ${summary.total} 条（无测试 ${summary.noTest} / 编号不存在 ${summary.noRule} / 常量不一致 ${summary.constMismatch}${summary.structure ? ` / 结构 ${summary.structure}` : ''}）\n`);
  }
  return gaps.length > 0 ? 1 : 0;
}

try {
  process.exit(run());
} catch (e) {
  process.stderr.write(`design-trace: 内部错误：${String((e && e.message) || e).split('\n')[0]}\n`);
  process.exit(3);
}
