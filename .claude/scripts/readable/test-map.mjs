// test-map.mjs —— 项目判断 map.json 里的 testLayers：逐条校验、把测试文件归到层（第五期测试契约 docs/readable-spec/phase5-test-contract.md A 节）。
// 分层是项目判断、不是事实：同一个 tests/ 下哪些是单元测试、哪些要起数据库，只有写测试的人说得清——所以由 AI 提议（proposed）、
// 人确认（confirmed），生成器只读、只校验。写法同第三期的 modules：id 的写法、paths 的通配、文件按先后归第一个匹配的层、
// 一个文件也没匹配到的层照留，用的都是 arch-map.mjs 那一份实现；这里只多一项 run（一行命令的原文，可以没有），少一项 layer。
// 对不上的不拦生成，进 tests.problems（{where, problem}，写法同 mapProblems）：只上测试设计这一份，不进数据库设计那张清单。
// 没有 testLayers（没写或写成空数组）时按目录分，status 记 default，页面上标明还没有项目判断（2026-12-07 第五期 Task 5.3）。
import { cmp } from './model.mjs';
import { MODULE_ID, assignByMap, dirModules, globRe, normPath } from './arch-map.mjs';
import { TEST_DIRS } from '../lib/design-rules.mjs';

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

// m 是读好的 map.json 顶层对象；statuses 是 proposed / confirmed（notes.mjs 的 STATUSES，传进来免得两处各写一份）。
// 返回 {layers, problems}：layers 为 null 表示没有分层的判断（按目录分）；每层 {at（在 testLayers 里的下标）, id, title, run, status, paths, res, unformed}。
// 问题按在文件里出现的先后。
export function readTestMap(m, statuses) {
  const problems = [], add = (where, problem) => problems.push({ where, problem });
  const v = m.testLayers;
  if (v === undefined || (Array.isArray(v) && !v.length)) return { layers: null, problems };
  if (!Array.isArray(v)) { add('testLayers', 'testLayers 该是数组，整项没用，按目录分'); return { layers: null, problems }; }
  const layers = [], ids = new Set();
  v.forEach((x, i) => {
    const w = `testLayers[${i}]`;
    if (!isObj(x)) return add(w, '该是对象，这一层没用');
    // id 不合写法或重复的层整个不用：页面地址由 id 推出，推不出；它匹配的文件归后面的层或「没归到哪一层的」，在首页看得见。
    if (typeof x.id !== 'string' || !MODULE_ID.test(x.id)) {
      return add(`${w}.id`, `id ${JSON.stringify(x.id ?? null)} 不合写法（只许小写字母、数字与连字符），这一层没用，它匹配的文件归后面的层或「没归到哪一层的」`);
    }
    if (ids.has(x.id)) return add(`${w}.id`, `层 id ${x.id} 与前面的层重复，按先出现的算，这一层没用`);
    ids.add(x.id);
    const title = typeof x.title === 'string' && x.title.trim() ? x.title : x.id;
    if (title === x.id && x.title !== x.id) add(`${w}.title`, `层 ${x.id} 没写标题，用 id 当标题`);
    let status = x.status;
    if (!statuses.includes(status)) { add(`${w}.status`, `层 ${x.id} 的 status 是 ${JSON.stringify(status ?? null)}，只认 proposed 或 confirmed；按 proposed（AI 提议）算`); status = 'proposed'; }
    const paths = Array.isArray(x.paths) ? x.paths.filter((p) => typeof p === 'string' && p).map(normPath) : [];
    const badPaths = !Array.isArray(x.paths) || paths.length < x.paths.length;
    if (badPaths) add(`${w}.paths`, `层 ${x.id} 的 paths 该是通配写法（非空字符串）的数组，${paths.length ? '认不出的几项没用' : '整项没用'}`);
    // run 是一行命令的原文（A 节）：写了却不是不换行的字符串的，按没写算——「怎么跑」那一格写「未写明」，不把半截命令当真。
    const run = typeof x.run === 'string' && x.run.trim() && !/[\r\n]/.test(x.run) ? x.run : null;
    if (x.run != null && run === null) add(`${w}.run`, `层 ${x.id} 的 run 该是一行命令的原文（不换行的字符串），按没写算`);
    // paths 整项没用的（一项也认不出）：文件为空，只记上面那条，不再顺带记「一个文件也没匹配到」（同 modules）。
    layers.push({ at: i, id: x.id, title, run, status, paths, res: paths.map(globRe), unformed: badPaths && !paths.length });
  });
  return { layers, problems };
}

// 按目录分（A 节）：一个测试文件归路径上最靠外的测试目录（连同它前面的路径）；不在这类目录里的（与代码放在一起的）归它路径上的第一段目录；
// 直接放在项目根下的归一层，id 是 root、标题「项目根」。层的 id 照按目录分模块的那一套推（arch-map.mjs 的 dirModules：末一段 → 几个撞了
// 全改整条路径 → 再撞接 -2）：每个层目录当一个代码根、交一个直接放在它下面的占位文件，推出来的就是那个目录的 id。项目根那一层总在里面占着
// root——目录推出 root 的（末一段就叫 root，或全是汉字推不出字母）算与它撞、改用整条路径；不然项目根下哪天多一个测试文件，那个目录的 id 就变了。
const PH = '\0';
function byDir(files) {
  const dirOf = (f) => {
    const segs = f.split('/').slice(0, -1), k = segs.findIndex((s) => TEST_DIRS.has(s));
    return k >= 0 ? segs.slice(0, k + 1).join('/') : segs.length ? segs[0] : '';
  };
  const by = new Map();
  for (const f of files) { const d = dirOf(f); (by.get(d) ?? by.set(d, []).get(d)).push(f); }
  const dirs = [...by.keys()].filter(Boolean);
  const ids = new Map(dirModules(['', ...dirs], [PH, ...dirs.map((d) => `${d}/${PH}`)]).map((x) => [x.files[0].slice(0, -PH.length - 1), x.id]));
  return [...by].map(([d, list]) => ({ id: ids.get(d), title: d || '项目根', run: null, status: 'default', files: list })).sort((a, b) => cmp(a.id, b.id));
}

// 把测试文件归到层。tm 是 readTestMap 的结果（经 notes.loadMap 交进来）；files 按路径排好。
// 返回 {layers: [{id, title, run, status, files: [路径]}], unlayered: [路径], problems: [{where, problem}]}：有项目判断时层按它的先后，
// 哪一层都没匹配到的进 unlayered；按目录分时每个文件都有层、按 id 排。
export function assignTests(tm, files) {
  if (tm.layers === null) return { layers: byDir(files), unlayered: [], problems: [...tm.problems] };
  // 一个文件被两层匹配、一层一个文件也没匹配到：判法与那两句话只许 arch-map.mjs 那一份，叫法传「层」。
  const { owner, problems } = assignByMap(tm.layers, files, '层'), at = new Map(tm.layers.map((l) => [l.id, l.at]));
  const layers = tm.layers.map((l) => ({ id: l.id, title: l.title, run: l.run, status: l.status, files: [] }));
  for (const f of files) if (owner.has(f)) layers[owner.get(f)].files.push(f);
  const more = problems.map((p) => ({ where: `testLayers[${at.get(p.module)}].paths`, problem: p.detail }));
  return { layers, unlayered: files.filter((f) => !owner.has(f)), problems: [...tm.problems, ...more] };
}
