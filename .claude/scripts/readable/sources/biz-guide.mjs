// biz-guide.mjs —— 业务入门与上手指南的取事实（第五期契约 docs/readable-spec/phase5-biz-guide-contract.md A、B 两节；规格 REQ-DOC-010、REQ-DOC-009）。
// 为什么有它：接手的人得先懂业务（这里的东西叫什么、规则按什么算），再照着装好环境、跑起来、跑通测试、改一处。两样都只取项目里现成的，
// 一个字不加不少地切块（与需求规格同一套切法、同一道还原自检，在 md-blocks.mjs）；AI 只写导读（notes-biz-guide.mjs），跑过没有只由人记（guide-runs.mjs）。
// 业务入门：需求规格里「规则与例外」那一章（不另切，用需求规格事实里那一章的块），加项目根 domain/ 下顶层的 .md（口径库，一域一文件）。
// 口径库的位置是框架定的、不进配置；配置的 ignore 命中的不算，判断由入口交进来（同设计详述）。两样都没有就是 null。
// 上手指南：配置的 guides 照清单先后切块（不认注入点），加根目录下的构建与依赖文件名（只要名字，给导读的上下文用；git 仓库里只认 git 认的）；配置里没有 guides 是 null。
// 这里不读 runs.json、不碰说明（架构稿 §3 禁边：sources 不引 notes、config）：上手指南的记录与导读版本由入口 pipeline.mjs 拼进来。
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { cmp } from '../model.mjs';
import { chapterNos } from '../model-spec.mjs';
import { readMd, SpecLoss } from './md-blocks.mjs';
import { gitListed, gitStore } from './git-files.mjs';

const DOMAIN = 'domain';
const RULES = '规则与例外';
const GUIDE = '上手指南'; // git 出错时报错里点名是哪一份
const ORDINAL = /^(?:\d+[.、]|[〇零一二三四五六七八九十百千]+、)\s*/u; // 章名开头的序号：3.、3、、三、，后面可有空白（契约 A 节）
// 根目录下的构建与依赖文件（契约 C 节那一张表，只认这些名字）；带 * 的只有三样，单列成正则。
const BUILD_FILES = new Set(['package.json', 'package-lock.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'yarn.lock', 'pyproject.toml', 'uv.lock', 'poetry.lock',
  'setup.py', 'setup.cfg', 'Pipfile', 'Pipfile.lock', 'environment.yml', 'pixi.toml', 'Makefile', 'justfile', 'Dockerfile', 'compose.yml', 'compose.yaml',
  'go.mod', 'Cargo.toml', 'pom.xml', 'build.gradle', 'build.gradle.kts', '.nvmrc', '.python-version', '.tool-versions', 'tox.ini', 'noxfile.py']);
const BUILD_GLOBS = [/^requirements.*\.txt$/, /^docker-compose.*\.yml$/, /^docker-compose.*\.yaml$/];

// 普通文件才算（跟着符号链接走；指向不存在的链接不是文件，不算）。
const isFile = (abs) => statSync(abs, { throwIfNoEntry: false })?.isFile() === true;

// 「规则与例外」那一章（契约 A 节）：二级标题里第一个去掉开头序号后正好是这四个字的。chapter 是它的章号，取自 model-spec.mjs 的 chapterNos——
// 与人读版需求规格的章页同一个口径（render/spec.mjs 的 chapters() 也是一个二级标题编一章、从 1 数，前言是第 00 章不占号），需求关联报章号也用它。
// blocks 是需求规格事实 sections 里那一章的块（标题本身不算，下级标题连同内容都算，到下一个同级或更高级的标题为止），只交锚点。
function rulesOf(spec) {
  const h2 = spec ? spec.sections.filter((s) => s.level === 2) : [];
  const k = h2.findIndex((s) => s.title.replace(ORDINAL, '') === RULES);
  return k < 0 ? null : { file: spec.file, chapter: chapterNos(spec.blocks)[h2[k].n - 1], blocks: h2[k].blocks.map((n) => spec.blocks[n - 1].anchor) };
}

// 口径库：domain/ 下直接放着的 .md，按文件名排（认法同 lib/design-rules.mjs 的 listDesignDocs），只认普通文件；目录不在是空清单。
function listDomain(root) {
  let names;
  try { names = readdirSync(join(root, DOMAIN)); }
  catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return []; throw e; }
  return names.filter((n) => n.endsWith('.md')).sort(cmp).map((n) => `${DOMAIN}/${n}`).filter((rel) => isFile(join(root, rel)));
}

// 业务入门（契约 A、B 节）。spec 是需求规格的事实（没配是 null）；ignored(rel)：这个相对路径是不是被配置的 ignore 命中了。
// 交回 null（两样都没有），或 { rules: {file, chapter, blocks} | null, domainDocs }，domainDocs 每一项与 archDocs 同一个形状 {file, blocks, sections}。
// 测试注入点 READABLE_FAIL_AT=biz-doc-cut 落在口径库第一份上（契约 E 节）；没有口径库就没有可下手的地方，直接报错。
export function extractBiz(root, spec, ignored) {
  const rules = rulesOf(spec), rels = listDomain(root).filter((rel) => !ignored(rel));
  if (process.env.READABLE_FAIL_AT === 'biz-doc-cut' && !rels.length) throw new SpecLoss('READABLE_FAIL_AT=biz-doc-cut：项目里没有口径库（domain/ 下顶层的 .md），没有可下手的地方，按要求模拟失败');
  const domainDocs = rels.map((rel, i) => readMd(root, rel, '口径库', i === 0 ? 'biz-doc-cut' : null));
  return rules || domainDocs.length ? { rules, domainDocs } : null;
}

// 根目录下的构建与依赖文件名（契约 B、C 节），按名排；只要名字，不读内容，只看根目录这一层。git 仓库里只认 git 认的——已跟踪的，加上没跟踪、
// 也没被 .gitignore 排掉的，判法同测试设计取文件那一套（git-files.mjs）：被排掉的本机文件（docker-compose.override.yml、.python-version 一类）
// 不算，不然上手导读过不过期跟着机器走、提交时页面在两台机器之间来回改。git 不在或不在工作树里照遍历；git 别的失败抛 GitFailed，报错点名上手指南。
// 由入口 pipeline.mjs 在测试设计取完文件之后再调：git 坏了时测试设计那一次先报，报错与第五期之前相同。
export function buildFiles(root) {
  const names = gitStore(root, GUIDE) === null ? readdirSync(root)
    : gitListed(root, false, GUIDE, '').map((e) => e.replace(/\/$/, '')).filter((e) => !e.includes('/'));
  return names.filter((n) => (BUILD_FILES.has(n) || BUILD_GLOBS.some((re) => re.test(n))) && isFile(join(root, n))).sort(cmp);
}

// 上手指南（契约 A、B 节）：配置里没有 guides 这一项（null）交回 null；空数组照样交回，docs 是空的。
// 交回 { docs（照清单先后，每一项与 archDocs 同一个形状）, codeRoots（配置里的，原样）}；runs、problems、noteVersion 与 buildFiles（上面那个函数）由入口拼进来。
export function extractGuide(cfg, root) {
  if (cfg.guides == null) return null;
  return { docs: cfg.guides.map((rel) => readMd(root, rel, '上手文档', null)), codeRoots: cfg.codeRoots };
}
