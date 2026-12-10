---
name: pattern_self-locating-bootstrap-attacks
description: 审「注册里内联引导代码、找不到脚本就从 cwd 往上找」这类自定位启动器的固定攻法；#167 两轮命中往上找越界、属主检查被软链/硬链绕过、分类器吞用户 -e 条目、cwd==根无锁
metadata:
  type: project
---

- 往上找越界各造一个标记钩子（打 uid / root / argv1）：项目里 `node_modules/<包>/.claude/hooks/同名`、临时 HOME 的 `~/.claude/hooks/同名`、`.claude/worktrees/<wt>/`（strict stop-gate：主仓有待审，cwd 进工作树就放行）、`/tmp/.claude/hooks` 由 uid 65534 种（node spawn 传 uid/gid，容器里本身是 root）。HEAD 形态同条件是 Cannot find module——都算新开的口子；照契约做的报需求存疑。
- 认根条件里的「文件归本人」别信：`statSync` 跟软链、硬链共享 inode。容器 root 造三变体——对方目录里软链到我的钩子、硬链我的钩子并自带 `lib/`、整个 `.claude/hooks` 软链到我的目录——各放一个写 PWN 文件的脚本；找到后 CLAUDE_PROJECT_DIR 换成对方目录，pre-commit-check 会起对方的 `.claude/scripts/readable-docs.mjs`。Linux 有 protected_hardlinks，Mac 没有（uid 501 能 ln root 的文件，实测）。堵法 lstat `.claude/hooks` 目录：真目录且归本人。
- 变异引导代码两处同改（hook-form.mjs 的 BOOT 尾部接 `.split(a).join(b)` + settings 21 条，片段在 settings 里须恰 21 处），否则 HS-5 先红盖住别的。每个认根条件各造一个「删掉这条」，再加「永远走退路」；吞输出的变异要打 `fs.writeSync` 的 fd 1/2 并 `syncBuiltinESMExports()`。`-e` 里 `require` 是全局，清理全局之后再用就 ReferenceError。
- 只在 Windows 才不同的写法（`split(p.sep)`）在 Linux 上是等价突变，用 path.win32 从引导代码里切出循环模拟：`includes('node_modules')` 分大小写，当前目录敲成 `Node_Modules` 就绕过。
- 必造的变异：往上找从 `dirname(cwd)` 起。夹具把 cwd 全放子目录，cwd==项目根（桌面会话最常见）没锁，全绿。
- 分类器放宽到「-e + 任意代码 + 框架路径」：造用户的 `-e` 包装（框架名字，模板位置 / 非模板事件各一）跑 setup——前者被换成模板引导代码（出两条），后者被删。测试里的用户 -e 条目常只用非框架名字，正好绕开。
- A/B 对拍夹具把 `.claude/settings.json` 写进 `.git/info/exclude`，否则换设置会触发自动升 strict，两边档位不同出假差异；process.exit 后的流截断、warning 里的 PID 本身就抖，先 A 对 A 跑几次再判。
- CI 的 Windows 格只跑「直接 node <钩子>」时，凡「经注册起」的东西 Windows 零覆盖；属主条件那条用例要 root 或免密 sudo，Mac 本地永远 SKIP。

**Why:** #167 两轮相关套件全绿时，上面几条都是手工复现出来的。
**How to apply:** 注册面加引导层 / 自定位 / 往上找类改动按上面攻；相关 [[pattern_registration-form-dual-support]]、[[pattern_installer-settings-sync-and-dryrun-sim]]、[[pattern_cross-platform-coverage-claims]]。
