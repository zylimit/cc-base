// git-files.mjs —— 「git 认的文件」怎么取（第五期测试契约 docs/readable-spec/phase5-test-contract.md A 节、业务入门与上手指南契约 C 节）。
// 项目在 git 工作树里时只算 git 认的——已跟踪的，加上没跟踪、也没被 .gitignore 排掉的（ls-files -co --exclude-standard；-z 切分，不走 shell）；
// git 不在（ENOENT）或者不在工作树里，由调用的一方照遍历；别的失败（safe.directory 不对、索引坏了这一类）抛 GitFailed，不悄悄退回遍历——
// 退回了，入库的页面就随机器变。测试设计取测试文件（tests-scan.mjs）与上手指南取根目录下的构建与依赖文件名（biz-guide.mjs）共用这一份，
// 报错里点名是哪一份（what）。2026-12-07 第五期 Task 5.5 从 tests-scan.mjs 原样搬来，测试设计的行为与报错一字不变。
import { spawnSync } from 'node:child_process';

export class GitFailed extends Error {}
const GIT = { shell: false, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, LC_ALL: 'C' } };
// 在 git 钩子里调用时，环境里带着 GIT_DIR、GIT_INDEX_FILE 这类：项目根那一次照旧继承（提交钩子里它读的正是要提交的那份索引）；对子模块与嵌套仓
// 跑的每一次 git 先去掉这一批指向仓库位置的变量（git 的 githooks 文档对钩子里操作别的仓库就是这么要求的），不然读的是伞仓的索引。
// 不照 rev-parse --local-env-vars 整张清：GIT_CONFIG_COUNT / KEY / VALUE 与 GIT_CONFIG_PARAMETERS 留着，环境变量给的 safe.directory 靠它们，
// git 自己进子模块时也留着这两样。
const REPO_VARS = new Set(['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_PREFIX', 'GIT_IMPLICIT_WORK_TREE']);
const SUB = { ...GIT, env: Object.fromEntries(Object.entries(GIT.env).filter(([k]) => !REPO_VARS.has(k))) };
// sub：对子模块与嵌套仓跑的（去掉上面那批变量）；项目根那一次不去。
export const git = (dir, sub, ...args) => spawnSync('git', ['-C', dir, ...args], sub ? SUB : GIT);

// 报错带上 git 报错的全文（修法提示常在第一行之后，只留第一行就丢了），由入口打一行起头、不打调用栈；子模块、嵌套仓里出的错点名是哪个仓库。
export function gitFailed(what, r, repo) {
  const why = r.error ? r.error.message : r.status === null ? `git 被信号 ${r.signal} 终止` : `git 退出码 ${r.status}`, said = String(r.stderr ?? '').trim();
  return new GitFailed(`${what}：取 git 认的文件失败（${why}）${repo ? `，出错的是项目里的 ${repo} 这个仓库` : ''}${said ? `\n${said}` : ''}`);
}

// root 在不在 git 工作树里：在的话交回它的存放处（rev-parse --git-common-dir 的原文，相对 root；同一个仓库的几份检出共用一个），
// git 不在或 root 不在工作树里交回 null（由调用的一方照遍历），别的失败抛 GitFailed。
export function gitStore(root, what) {
  const at = git(root, false, 'rev-parse', '--is-inside-work-tree', '--git-common-dir'), [inside, store] = String(at.stdout ?? '').split('\n');
  if (at.error?.code === 'ENOENT' || (at.status === 0 && inside.trim() === 'false') || (at.status !== 0 && /not a git repository/.test(at.stderr ?? ''))) return null;
  if (at.error || at.status !== 0) throw gitFailed(what, at, '');
  return store;
}

// 一个仓库（dir）里 git 认的条目，去重、去掉空的，按 git 给的先后；路径相对 dir，没跟踪的嵌套仓是带结尾斜杠的一条（nested/）。
// repo 是这个仓库在项目里的位置（项目根是 ''），只用来在报错里点名。
export function gitListed(dir, sub, what, repo) {
  const ls = git(dir, sub, 'ls-files', '-co', '--exclude-standard', '-z');
  if (ls.error || ls.status !== 0) throw gitFailed(what, ls, repo);
  return [...new Set(ls.stdout.split('\0'))].filter(Boolean);
}
