// test-layer.mjs —— 测试设计每层一页 test/layer-<id>.html（第五期测试契约 docs/readable-spec/phase5-test-contract.md D 节「每层一页」；规格 REQ-DOC-008）。
// 为什么单放：一层几十上百个测试文件，每个文件要列出用例名、标的规则、提到的需求，首页放不下，也不该放——首页只答「分几层、各怎么跑、
// 守没守着」，要查某个文件测了什么到这一页。用例名照事实里的 name 出（pytest 类里的是「类名::方法名」），不还原、不改写；
// 一个文件多于 30 条的前 30 条列出、其余收进可展开的区（打印时展开）；读不出用例的：shell 与 other 写「这类文件读不出用例」，
// pytest、js 文件读不出的（词法切不动、文件读不了）写「这个文件读不出用例」。
// 用例的行号不上页面：页面是入库的生成物，测试文件里随便加一条用例，后面每条的行号都跟着变（同架构稿 §8 代码文件的行号不上页面）。
// 读回标记同首页（test.mjs）：标题 data-section="title"、开头报数 data-section="tally"、「怎么跑」与出处标记 data-section="run"，
// 文件清单 data-section="files"、一个文件一行 data-row（隐去之后的路径），要比的格子 data-k；同一格里几个名字各带一个 data-k，核对器按先后逐个读回。
// 只读经 test.mjs 隐去过的那一份（view），只出字符串，落盘在 publish.mjs。几样首页也要用的小件（页名、「怎么跑」那一格、带 data-k 的路径）放在这里转出。
import { esc, code, page, table, origin } from './layout.mjs';
import { CSS, judgedMark, row, section, none, folded } from './arch-kit.mjs';

export const TEST = '测试设计';
export const CASE_TOP = 30; // D 节：一个文件的用例多于 30 条，其余收进可展开的区
export const layerFile = (id) => `layer-${id}.html`; // 相对 test/；层的 id 只有小写字母、数字与连字符（test-map.mjs 校验过），不用转码
// 带 data-k 的路径：斜杠后面给折行点（同 arch-kit 的 pathCode），键显示在格子里、不只放在 data-row 属性里。
export const pathK = (key, p) => `<code data-k="${key}">${esc(p).replace(/\//g, '/<wbr>')}</code>`;
// 编号（规则、需求）：一个编号整个不折行（共用样式里现成的 nw），几个编号只在「、」后面折——断在编号中间的连字符处会读错。
// 打印时共用样式把 nw 放开（表格要压进纸宽），那时编号仍可能断在连字符处。
export const idCode = (x, key) => `<code class="nw"${key ? ` data-k="${key}"` : ''}>${esc(x)}</code>`;
// 「怎么跑」（D 节第 3 段）：项目判断里那一行命令的原文，没写的是「未写明」；旁边标出处（E 节：AI 提议的、人已确认的，还是按目录分的），
// 没写命令的照样标——接手的测试靠它判断分层有没有人定过。命令与出处标记各带一个 data-k，核对分开比。首页分层一览与层页顶上同一个写法。
export const runCell = (l) => `<span data-k="run">${l.run == null ? '<span class="muted">未写明</span>' : code(l.run)}</span> <span data-k="judged">${judgedMark(l.status)}</span>`;

const ids = (list, key) => (list.length ? list.map((x) => idCode(x, key)).join('、') : '<span class="muted">没有</span>');
// 读不出用例的两种说法（D 节「每层一页」）：shell 与 other 这类文件本来就读不出；pytest、js 是这一个文件读不出（词法切不动、文件读不了）。
const unread = (kind) => (kind === 'pytest' || kind === 'js' ? '这个文件读不出用例' : '这类文件读不出用例');
function cases({ cases: list, kind }) {
  if (list === null) return `<span class="muted" data-k="unreadable">${unread(kind)}</span>`;
  const ul = (xs) => `<ul class="pairs">${xs.map((x) => `<li><code data-k="case">${esc(x)}</code></li>`).join('\n')}</ul>`, rest = list.slice(CASE_TOP);
  return `<span data-k="count">${list.length}</span> 条${list.length ? ul(list.slice(0, CASE_TOP)) : ''}${rest.length ? `\n${folded(`还有 ${rest.length} 条`, ul(rest))}` : ''}`;
}

// v：test.mjs 隐去过的那一份；l：这一层（隐去过，数取自事实的 layers）；title：文档集的标题（已隐去）。
export function layerPage(v, l, title) {
  const files = v.files.filter((f) => f.layer === l.id);
  const n = (key, val) => `<span data-k="${key}">${val}</span>`;
  const rows = files.map((f) => row(f.file, [`${pathK('key', f.file)}<br><span class="muted" data-k="kind">${esc(f.kind)}</span>`, cases(f), ids(f.rules, 'rule'), ids(f.reqs, 'req')]));
  const byDir = l.status === 'default'
    ? `<p class="muted">这一层是按目录分的，还没有项目判断：${l.id === 'root' ? '直接放在项目根下的测试文件' : `目录 ${code(l.title)} 下的测试文件`}。</p>` : '';
  const body = [
    `<h1 data-section="title"><span data-k="title">${esc(l.title)}</span></h1>`,
    `<p class="lead" data-section="tally">层 <code data-k="layer">${esc(l.id)}</code>：测试文件 ${n('files', l.files)} 个、读得出的用例 ${n('cases', l.cases)} 条、读不出用例的文件 ${n('unread', l.unread)} 个。${origin('fact')}</p>`,
    byDir,
    `<p data-section="run">怎么跑：${runCell(l)}</p>`,
    section('files', `<h2>测试文件（${files.length} 个）</h2>\n<p class="muted">用例名照测试文件里的写法（pytest 类里的写成「类名::方法名」）；标的规则是文件里 <code># rule:</code> / <code>// rule:</code> 标签写的编号，提到的需求是文件正文里出现的需求编号。种类照扩展名认：pytest、js、shell、other。</p>\n`
      + (files.length ? table(['测试文件', '用例', '标的规则', '提到的需求'], rows, ['30%', null, '17%', '17%']) : none('这一层一个测试文件也没匹配到'))),
  ].filter(Boolean).join('\n');
  return { path: `test/${layerFile(l.id)}`, html: page({ title: [l.title, TEST, title].join(' · '), depth: 1, crumbs: [['文档首页', 'index.html'], [TEST, 'test/index.html'], [l.title]], body, css: CSS }) };
}
