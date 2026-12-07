// guide-runs.mjs —— 「照着跑过没有」的记录 docs/readable-src/runs.json：读与逐条校验（第五期契约 docs/readable-spec/phase5-biz-guide-contract.md A、B 节；规格 REQ-DOC-009）。
// 这份是人记的项目记录，同 map.json 归 notes 读（架构稿 §2 notes、§3「数据所有权」）：生成器只读、只校验，一个字节不写。
// 只记人跑过的——AI 不许凭自己跑过就记；人说跑过、由 AI 代为落笔的，by 写跑的那个人、note 照人的原话（技能里写明）。
// 两种「不对」照 map.json 分开：整份不成立（不是合法 JSON、顶层不是对象、version 不是 1）是用法错，抛 ConfigError 由入口报退出码 2 并点名文件；
// 某一条对不上的那一条不用，进 problems（{where, problem}，写法同 mapProblems），不拦生成——拦了，读者连上手指南都拿不到。
// 文件不在等于一条都没记。上手指南要配置里有 guides 这一项才有，这份也只在那时读（入口 pipeline.mjs 的 collect）。
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { EXCERPT_LEN } from './model.mjs';
import { ConfigError } from './notes-store.mjs';
import { readJson } from './config.mjs';
import { cutWhole } from './sensitive.mjs';

export const RUNS = 'docs/readable-src/runs.json';
export const STEPS = ['env', 'run', 'test', 'change']; // REQ-DOC-009 的四件事，按这个先后：装好环境、跑起来、跑通测试、示范性的小改动
const RESULTS = ['pass', 'fail'];
const bad = (msg) => { throw new ConfigError(msg); };
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
// 说明里引写错的原值（A 节）：照 JSON 写，超过 80 个字的只引前 80 个字，截口不切开要隐去的字——隐去在页面上做，
// 先截后隐去，截剩的半截地址或口令认不出、原样上了上手指南首页（同需求关联的标签，5.5 审查补清；sensitive.mjs 的 cutWhole）。
const show = (v) => cutWhole(JSON.stringify(v ?? null), EXCERPT_LEN).text;

// 真有的日子：YYYY-MM-DD，月 1～12，日不超过那个月的天数（闰年按公历：逢四闰、逢百不闰、逢四百又闰）。
function realDay(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = m.slice(1).map(Number), leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  return mo >= 1 && mo <= 12 && d >= 1 && d <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
}

// 一条记录哪里对不上：按 step、result、on、by、guide、note 的先后查，交回第一处 [字段, 原因]，对得上的交回 null。
// 一条只记第一处：这一条反正整条不用，报数「记录对不上的 P 条」与 problems 一一对应。guide、note 写成 null 的按没写算（同 testLayers 的 run），
// guide 写成空串或全是空白的也按没写算（A 节）：不进 problems、读出来是 null——不然核对单会写「导读改过（跑的时候是 ），之后没人再跑过」。
function flaw(x) {
  if (!STEPS.includes(x.step)) return ['step', `step 是 ${show(x.step)}，只认 ${STEPS.join('、')}`];
  if (!RESULTS.includes(x.result)) return ['result', `result 是 ${show(x.result)}，只认 ${RESULTS.join('、')}`];
  if (typeof x.on !== 'string' || !realDay(x.on)) return ['on', `on 是 ${show(x.on)}，该是 YYYY-MM-DD 写的、真有的日子`];
  if (typeof x.by !== 'string' || !x.by.trim()) return ['by', x.by === undefined ? '没写 by（谁照着跑的）' : `by 是 ${show(x.by)}，该是跑的那个人的名字`];
  for (const k of ['guide', 'note']) if (x[k] != null && typeof x[k] !== 'string') return [k, `${k} 是 ${show(x[k])}，有的话该是字符串`];
  return null;
}

// 返回 {runs, problems}：runs 四步各一项 {step, latest}，按 STEPS 的先后；latest 取 on 最晚的那条，同一天的取文件里靠后的，
// 形状 {by, on, result, guide, note}（guide、note 没写的是 null，guide 是空串或全是空白的同没写）；这一步一条用得上的都没有时 latest 为 null。problems 按在文件里出现的先后。
// guide 交出去的是去掉两头空白的（D 节「两头的空白不算」）：出页面（render/guide.mjs）与核对（check-biz-guide.mjs）都拿它与导读版本比，在这一处去，两边才一致。
export function readRuns(root) {
  const problems = [], add = (where, problem) => problems.push({ where, problem }), latest = new Map();
  if (existsSync(join(root, RUNS))) {
    const m = readJson(root, RUNS, '照着跑过的记录');
    if (!isObj(m)) bad(`照着跑过的记录的顶层该是对象：${RUNS}`);
    if (m.version !== 1) bad(`照着跑过的记录的 version 只认 1，现在是 ${JSON.stringify(m.version)}：${RUNS}`);
    if (m.guide !== undefined && !Array.isArray(m.guide)) add('guide', 'guide 该是记录的数组，整段没用，当作一条都没记');
    else (m.guide ?? []).forEach((x, i) => {
      const w = `guide[${i}]`, f = isObj(x) ? flaw(x) : [null, '该是对象'];
      if (f) return add(f[0] ? `${w}.${f[0]}` : w, `${f[1]}，这一条没用`);
      const cur = latest.get(x.step);
      if (!cur || x.on >= cur.on) latest.set(x.step, { by: x.by, on: x.on, result: x.result, guide: x.guide?.trim() || null, note: x.note ?? null });
    });
  }
  return { runs: STEPS.map((step) => ({ step, latest: latest.get(step) ?? null })), problems };
}
