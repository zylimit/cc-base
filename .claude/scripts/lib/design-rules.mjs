// design-rules.mjs —— 设计详述（docs/design/*.md）的认法：规则编号怎么认、哪些是现行哪些已取代、文首的代码范围怎么通配、
// 哪些文件算测试文件、测试里的 rule 标签怎么扫、结构缺口报哪几句（规矩见 .claude/rules/design-detail.md）。
// 为什么有它：这些原先只在 design-trace.mjs 里；人读文档的算法设计那一份（第五期契约 docs/readable-spec/phase5-design-contract.md
// B 节「同一口径只许一份实现」）也要按同一套认法取事实，两处各写一份迟早对不上，所以搬成一个库，design-trace.mjs 与生成器都引它。
// 搬的时候逐字照搬，design-trace.mjs 的输出与退出码不变；常量值的比对没搬，留在 design-trace.mjs——页面不报常量对不对。
// 比原先多认的只有给页面用的几样（规则的标题、「代码」「常量」两个字段的原文、取代记录的标题与行号、代码范围的原样条目），
// 都另记在新的键上，design-trace.mjs 用的那几个键一个没动。
// 后来按第五期契约 H 节（#156）又多认了「数据结构」那张表（名称与代码位置，同样另记在新的键 structs 上），structureGaps
// 在原有几种之后接着报表里的代码位置没写、文件不在、文件里找不到那个名字——查文件得知道项目根，所以它多了一个参数。
// H 节「残留修」（#163）又改了四处：两张表共用一个拆格的写法（splitRow，格里写的 \| 不分格）；名称是真的而代码位置还是占位的照报没写；
// 「文件:名字」在第一个半角或全角冒号处分开；代码位置的文件大小写照原样核（isFileExact，design-trace.mjs 的常量表也用它）。
// 只依赖 node 内置模块、不 import .claude/harness：design-trace.mjs 文件头的约定，引擎坏了那道闸也要能跑。

import fs from 'node:fs';
import path from 'node:path';

export const ID_SRC = '[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+';
const FENCE_RE = /^\s{0,3}(?:```|~~~)/;
// 代码扩展名表、测试目录名与跳过的两张表另导出给人读文档的测试设计那一份（readable/sources/tests-scan.mjs、readable/test-map.mjs）：
// 哪些文件算测试文件、按目录分层时哪一级算测试目录、git 认的那批文件再跳过哪些目录，与这里同一份（2026-12-07 第五期 Task 5.3，只加了 export）。
export const CODE_EXT = new Set(['.py', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.sh', '.ps1', '.go', '.rs', '.java', '.kt',
  '.kts', '.c', '.cc', '.cpp', '.h', '.cs', '.rb', '.php', '.swift', '.scala', '.vue']);
export const SKIP_ANY = new Set(['.git', 'node_modules', '.venv', 'venv', 'dist', 'build', 'out', '__pycache__']); // 任意深度
export const SKIP_ROOT = new Set(['.claude', 'docs']); // 只在项目根跳过，tests/docs/ 这类要扫
export const TEST_DIRS = new Set(['test', 'tests', 'spec', '__tests__']);
const TEST_NAME = /^test_|_test\.|\.test\.|\.spec\.|Tests?\.(?:java|kt)$|Tests\.[^.]+$/;

// ---------------------------------------------------------------------------
// 设计详述解析：围栏与 HTML 注释内不扫；二级段切分；规则标题；代码范围；常量表
// ---------------------------------------------------------------------------

// fence 给了就顺手记下每一行与围栏的关系（1 围栏的起止行、2 围栏里面、别的不记）：字段值写成围栏的要回原文取字，得知道哪几行是。
function cleanLines(text, fence) {
  let inFence = false;
  let inComment = false;
  return text.replace(/\r\n?/g, '\n').split('\n').map((l, i) => {
    if (inComment) {
      const e = l.indexOf('-->');
      if (e < 0) return '';
      inComment = false;
      l = l.slice(e + 3);
    }
    if (FENCE_RE.test(l)) { inFence = !inFence; if (fence) fence[i] = 1; return ''; }
    if (inFence) { if (fence) fence[i] = 2; return ''; }
    l = l.replace(/<!--.*?-->/g, '');
    const s = l.indexOf('<!--');
    if (s >= 0) { inComment = true; l = l.slice(0, s); }
    return l;
  });
}

const cell = (c) => c.replace(/`/g, '').trim();
// 表格的一行拆成格（两张表共用，#163）：去掉首尾的 |，格里写的 \| 是一根竖线、不分格（GFM 的写法），拆完换回 |；不带 \| 的行同原先。
const splitRow = (l) => l.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).map((c) => cell(c.replace(/\\\|/g, '|')));

/** 通配规范化与编译（与 three-file-sync-gate 同口径）：\ 当 /、去开头 ./ 与末尾 /；无 * 按目录或文件前缀。 */
export function globToRe(raw) {
  const g = raw.trim().replace(/\\/g, '/').replace(/^(?:\.\/)+/, '').replace(/\/+$/, '');
  const esc = (c) => c.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  if (!g.includes('*')) return new RegExp('^' + esc(g) + '(?:/.*)?$');
  let re = '';
  for (let i = 0; i < g.length; i++) {
    if (g[i] !== '*') { re += esc(g[i]); continue; }
    if (g[i + 1] === '*') {
      i++;
      if (g[i + 1] === '/') { i++; re += '(?:.*/)?'; } else re += '.*';
    } else re += '[^/]*';
  }
  return new RegExp('^' + re + '$');
}

/** docs/design/ 下直接放着的 .md 的文件名，按文件名排序；目录不在是空清单。 */
export function listDesignDocs(root) {
  let names = [];
  try { names = fs.readdirSync(path.join(root, 'docs', 'design')).filter((n) => n.endsWith('.md')).sort(); } catch (_e) { /* 无目录 */ }
  return names;
}

// 编号后面的一句话标题：去掉编号与标题之间的 ** 包裹、标点与空白，再去掉末尾的 ** 。
const titleAfter = (rest) => rest.replace(/^[\s*_`]+/, '').replace(/^[:：,，、.。;；—–-]+\s*/, '').replace(/[\s*]+$/, '');
// 规则条目里的字段行：`- **代码**：…`、`1. **常量**：…`（列表记号有序无序都认，与 ITEM_RE 一致；记号与 ** 可有可无）。
// 冒号写在粗体里面的（`**代码：**`）单列一支放前面：收尾的 ** 是字段名的，不算进值里；
// 只有开头带 ** 才走这一支，`代码：**值**` 里值自己的粗体照留。
const FIELD_RE = /^(\s*)(?:(?:[-*+]|\d+[.)])\s+)?(?:\*\*(代码|常量)\s*[:：]\s*\*\*|(?:\*\*)?(代码|常量)(?:\*\*)?\s*[:：])\s*(.*)$/;
const FIELD_KEY = { 代码: 'code', 常量: 'constants' };
// 列表项的开头（有序的也算）：一条规则下第一个列表项的缩进就是它第一层列表的缩进。
const ITEM_RE = /^\s*(?:[-*+]|\d+[.)])\s/;

/**
 * 一份设计详述的文本 → 解析结果。design-trace 用的：current（编号 → 行号）、superseded（编号 → 被谁取代）、consts、globs、
 * rangeLine、placeholder、bad。给页面用的另记：rules（现行规则，按先后，{ id, title, line, code, constants }）、
 * supersededList（取代记录，{ id, title, line }）、scope（代码范围那一行里反引号括起的条目，原样）。
 * 数据结构表的行另记在 structs（按表里的先后，{ name, where, line }，两格去了反引号与首尾空白，代码位置还是占位的记成空串），给 structureGaps 核代码位置。
 */
export function parseText(text, rel) {
  const fence = [];
  const lines = cleanLines(text, fence);
  const raw = text.replace(/\r\n?/g, '\n').split('\n');   // 原始行：围栏里的字在 lines 里已经抹成空行，字段值要从这里取
  const d = { rel, current: new Map(), superseded: new Map(), consts: [], globs: [], rangeLine: 0, placeholder: false, bad: [],
    rules: [], supersededList: [], scope: [], structs: [] };
  let sec = '';
  let header = null;
  let ds = false;      // 最近的二级或三级标题里含「数据结构」
  let sHead = null;    // 这一段连着的 | 行是数据结构表时，名称与代码位置两格的下标
  let cur = null;   // 正在读字段的那条现行规则
  let fld = null;   // 正在续行的字段：{ key, indent, fence }；fence 是正在读的那个围栏起始行的缩进，不在围栏里是 -1
  let base = -1;    // 这条规则下第一层列表的缩进，还没见到列表项是 -1
  const idRe = new RegExp(`^(${ID_SRC})`);
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    // 一到四级标题收住当前规则；五级、六级是规则里面再分的小标题，规则不变，小标题后面的字段照认（列表的层次从它下面重新数）。
    if (/^#{1,4}\s/.test(l)) { cur = null; fld = null; }
    if (/^#{1,6}\s/.test(l)) base = -1;
    if (/^#{2,3}(?:\s|$)/.test(l)) ds = l.includes('数据结构');   // 数据结构表所在的段管到下一个二级或三级标题
    const h2 = /^##\s+(.+?)\s*$/.exec(l);
    if (h2) { sec = h2[1]; header = null; continue; }
    const rg = /^>\s*代码范围[:：](.*)$/.exec(l);
    if (rg && !d.rangeLine) {
      d.rangeLine = i + 1;
      for (const x of rg[1].matchAll(/`([^`]+)`/g)) {
        d.scope.push(x[1]);
        if (x[1].includes('{{')) d.placeholder = true; else if (x[1].trim()) d.globs.push(x[1].trim());
      }
      continue;
    }
    const h4 = /^####\s+(.*)$/.exec(l);
    if (h4) {
      if (h4[1].includes('{{')) { d.placeholder = true; continue; }
      const head = h4[1].replace(/^[\s*_`]+/, '');
      const m = idRe.exec(head);  // 编号后面跟什么都行（全角标点、**包裹）
      if (sec.includes('取代记录')) {
        if (m) {
          const by = /被\s*(.+?)\s*取代/.exec(h4[1]);
          if (!d.superseded.has(m[1])) d.supersededList.push({ id: m[1], title: titleAfter(head.slice(m[1].length)), line: i + 1 });
          d.superseded.set(m[1], by ? by[1] : '');
        }
      } else if (m) {
        if (!d.current.has(m[1])) {
          d.current.set(m[1], i + 1);
          cur = { id: m[1], title: titleAfter(head.slice(m[1].length)), line: i + 1, code: '', constants: '' };
          d.rules.push(cur);
        }
      } else if (sec.includes('规则')) d.bad.push({ line: i + 1, text: l.trim() });
      continue;
    }
    if (cur && fence[i]) {
      // 字段值写成围栏的：起始行比字段缩进更深才算它的续行，围栏里的字从原始行照取（只去掉围栏自己的缩进与行尾空白），起止两行不取。
      const ind = /^\s*/.exec(raw[i])[0].length;
      if (!fld) continue;
      if (fence[i] === 2 && fld.fence >= 0) cur[fld.key] += (cur[fld.key] ? '\n' : '') + raw[i].slice(Math.min(ind, fld.fence)).trimEnd();
      else if (fence[i] === 1 && fld.fence >= 0) fld.fence = -1;
      else if (fence[i] === 1 && ind > fld.indent) fld.fence = ind;
      else fld = null;
      continue;
    }
    if (cur) {
      // 字段的原文：字段名之后到行尾；后面缩进更深的行（逐个列的多处代码）算它的续行，空行或缩进不更深的行收住。
      // 字段行只认这条规则下第一层列表里的：别的字段下面缩进的子项（「规则」下面的「- 代码：……」）是那个字段的正文，不是这条规则的字段。
      const f = FIELD_RE.exec(l);
      const ind = /^\s*/.exec(l)[0].length;
      if (base < 0 && ITEM_RE.test(l)) base = ind;
      if (f && !(fld && ind > fld.indent) && !(base >= 0 && ind > base)) {
        const key = FIELD_KEY[f[2] || f[3]];   // 字段名在哪一支就在哪一组
        fld = cur[key] === '' ? { key, indent: f[1].length, fence: -1 } : null;   // 同一条里写了两遍的只认第一处
        if (fld) cur[key] = f[4].trimEnd();
      } else if (fld && l.trim() !== '' && ind > fld.indent) cur[fld.key] += (cur[fld.key] ? '\n' : '') + l.trim();
      else fld = null;
    }
    // 数据结构表（第五期契约 H 节）：连着的一段 | 行的第一行是表头，在数据结构段里、有「名称」「代码位置」两格才算；
    // 名称带 {{ 的是模板占位、两格都空的是接着上一行写的，都不算；名称是真的而代码位置还是占位的，当作没写代码位置照报（#163）；
    // 只是别的格还留着 {{…}} 的照核。
    if (/^\s*\|/.test(l)) {
      const cs = splitRow(l);
      if (!/^\s*\|/.test(lines[i - 1] ?? '')) {
        sHead = ds && cs.includes('名称') && cs.includes('代码位置') ? { name: cs.indexOf('名称'), where: cs.indexOf('代码位置') } : null;
      } else if (sHead && !cs.every((c) => /^:?-+:?$/.test(c))) {
        const name = cs[sHead.name] || '';
        const w = cs[sHead.where] || '';
        const where = w.includes('{{') ? '' : w;
        if ((name || where) && !name.includes('{{')) d.structs.push({ name, where, line: i + 1 });
      }
    }
    if (!sec.includes('常量表') || !/^\s*\|/.test(l)) continue;
    const cells = splitRow(l);
    if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue;
    if (!header) {
      const idx = { name: cells.indexOf('常量名'), value: cells.indexOf('值'), where: cells.indexOf('代码位置') };
      if (idx.name >= 0 && idx.value >= 0 && idx.where >= 0) header = idx;
      continue;
    }
    if (l.includes('{{')) continue;
    d.consts.push({ name: cells[header.name] || '', value: cells[header.value] || '', where: cells[header.where] || '', line: i + 1 });
  }
  return d;
}

export const parseDoc = (file, rel) => parseText(fs.readFileSync(file, 'utf8'), rel);

/**
 * 一份设计详述的结构缺口，按 design-trace 清单里的先后：规则标题解析不出编号、没有现行规则、没有代码范围行或只有占位、
 * 某条通配匹配 0 个文件，再按表里的先后接数据结构表的代码位置（没写或是占位、文件不在或大小写不符、文件里找不到那个名字，一行最多一条）。
 * files 是 listFiles 给的项目文件清单，root 是项目根（查代码位置的文件要它）。每条 { id, where, detail }，detail 就是清单上那一句。
 */
export function structureGaps(d, files, root) {
  const out = [];
  const gap = (id, where, detail) => out.push({ id, where, detail });
  for (const b of d.bad) gap('', `${d.rel}:${b.line}`, `规则段里的标题解析不出编号：${b.text}`);
  if (d.current.size === 0) gap('', d.rel, d.placeholder ? '只有模板占位，没有一条现行规则' : '没有一条现行规则');
  if (!d.rangeLine) gap('', d.rel, '文首没有「> 代码范围：」行');
  else if (d.globs.length === 0) gap('', `${d.rel}:${d.rangeLine}`, '代码范围只有模板占位或没有可用通配');
  for (const g of d.globs) {
    const re = globToRe(g);
    if (!files.some((f) => re.test(f))) gap(g, `${d.rel}:${d.rangeLine}`, `代码范围通配 ${g} 在项目里匹配 0 个文件（遍历跳过 ${[...SKIP_ANY].join(' ')}，根目录另跳 .claude docs）`);
  }
  // 数据结构表（第五期契约 H 节）：有表而没交项目根是调用方漏了，当场报错，不当成都在。
  if (d.structs.length && typeof root !== 'string') throw new Error('structureGaps 没交项目根，核不了数据结构表的代码位置');
  for (const s of d.structs) {
    const who = s.name || `第 ${s.line} 行`;
    const at = `${d.rel}:${s.line}`;
    if (!s.where) { gap(s.name, at, `数据结构 ${who} 没写代码位置`); continue; }
    // 「文件:名字」在第一个冒号（半角 : 或全角 ：，#163）处分开；文件里的 \ 当 /、去掉开头的 ./，句子里写整理后的。
    // 绝对路径、用 .. 走出项目根、大小写与磁盘上的不一致的，都不算项目里的文件。
    const k = s.where.search(/[:：]/);
    const file = (k < 0 ? s.where : s.where.slice(0, k)).trim().replace(/\\/g, '/').replace(/^(?:\.\/)+/, '');
    const name = k < 0 ? '' : s.where.slice(k + 1).trim();
    const abs = path.resolve(root, file);
    const inside = !path.isAbsolute(file) && !/^\.\.(?:[\\/]|$)/.test(path.relative(path.resolve(root), abs));
    if (!inside || !isFileExact(root, file)) gap(s.name, at, `数据结构 ${who} 的代码位置 ${file} 不存在`);
    else if (name && !hasWord(fs.readFileSync(abs, 'utf8'), name)) gap(s.name, at, `数据结构 ${who} 的代码位置 ${file} 里找不到 ${name}`);
  }
  return out;
}

// 找的是完整的一个词：前后都不是字母（含汉字）、数字、下划线或 $；按文件原文找，注释里的也算。
function hasWord(text, w) {
  const esc = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\p{L}\\p{N}_$])${esc}(?![\\p{L}\\p{N}_$])`, 'u').test(text);
}

// 代码位置的文件在不在（数据结构表与 design-trace.mjs 的常量表共用，#163）：rel 是 root 下的文件（软链照跟），且 root 往下每一级的名字
// 与读目录读出的两边都规范成 NFC 后一字不差。大小写照原样核，三个平台结论一样；Mac 盘上常存 NFD 而 git 存 NFC，写法不同在 Mac 上不误报，
// Linux 按字节找文件，写法不同照旧报不存在，同原先。只比 root 往下的，root 自带的软链（Mac 的 /var）不碍事；目录读不了照抛。
export function isFileExact(root, rel) {
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return false;
  let dir = path.resolve(root);
  for (const seg of path.relative(dir, abs).split(path.sep)) {
    if (seg !== '..' && !fs.readdirSync(dir).some((n) => n.normalize('NFC') === seg.normalize('NFC'))) return false;
    dir = path.join(dir, seg);
  }
  return true;
}

// ---------------------------------------------------------------------------
// 文件遍历与测试标签：只认测试文件里的 `# rule:` / `// rule:`，每项必须是编号形态
// ---------------------------------------------------------------------------

/** 项目里全部文件（相对路径）。跳过规则：SKIP_ANY 任意深度，SKIP_ROOT 只在根目录。 */
export function listFiles(root) {
  const out = [];
  const walk = (dir, rel) => {
    let ents;
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (_e) { return; }
    for (const e of ents) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (!SKIP_ANY.has(e.name) && !(rel === '' && SKIP_ROOT.has(e.name))) walk(path.join(dir, e.name), r);
      } else if (e.isFile()) out.push(r);
    }
  };
  walk(root, '');
  return out;
}

export function isTestFile(rel) {
  const parts = rel.split('/');
  return parts.slice(0, -1).some((s) => TEST_DIRS.has(s)) || TEST_NAME.test(parts[parts.length - 1]);
}

/** 代码文件里的 rule 标签：测试文件里的进 tags，别的文件里的进 stray（不算数，只提示）。每项 { id, where: '路径:行号' }。 */
export function scanTags(root, files) {
  const tags = [];
  const stray = [];
  const re = /(?:#|\/\/)\s*rule\s*[:：]\s*(.+)$/;
  const idOnly = new RegExp(`^${ID_SRC}$`);
  for (const rel of files.filter((f) => CODE_EXT.has(path.extname(f)))) {
    let text;
    try { text = fs.readFileSync(path.join(root, rel), 'utf8'); } catch (_e) { continue; }
    if (!/rule\s*[:：]/.test(text)) continue;
    const test = isTestFile(rel);
    text.split(/\r?\n/).forEach((l, i) => {
      const m = re.exec(l);
      if (!m) return;
      for (const id of m[1].split(/[,，]/).map((x) => x.trim().split(/\s+/)[0]).filter((x) => idOnly.test(x))) {
        (test ? tags : stray).push({ id, where: `${rel}:${i + 1}` });
      }
    });
  }
  return { tags, stray };
}
