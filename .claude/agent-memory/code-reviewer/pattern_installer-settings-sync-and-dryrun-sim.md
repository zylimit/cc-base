---
name: pattern_installer-settings-sync-and-dryrun-sim
description: 审安装器「框架条目跟模板同步 + dry-run 在副本上模拟真装」的固定攻法；2026-12-08 #129 一轮命中四个无牙条款与一句过期指引
metadata:
  type: project
---

- 规则逐条款各造一个突变：拿空的事件删掉 / 没写 matcher 不等于 "" / 模板有而条目缺的键补上 / 点名去重——#129 红锁套这四个突变全活，组级删空、挪位、删多余键、模拟少一步都有牙。
- dry-run 纯度：目录指纹 + `TMPDIR=<专用空目录>` 数残留，成功路径与失败路径（坏 JSON）各跑一次；setup.sh 只开 `set -u`，命令替换失败不会跳过后面的 rm。
- 合并语义一改，去 grep 降级分支的指引文案（无 jq 时的手工合并要点）——它还在讲旧规则，dry-run 又照实报 skip，人只能照旧指引做。
- 「是不是这单带出来的」用新旧对拍：`git show HEAD:setup.sh` 落一份，同一夹具两边跑，比 hooks JSON（hook-form 的 classify 不看模板注册表，HEAD 已如此）。
- ps1 臂只跑子集时，点名哪些 ps1 专有分支（字段改写、删空事件、Ordinal 排序）任何测试都走不到——ps1 没真跑过，风险正在那里。
- 5.1 不承诺（#30），但 `Set-Content -Encoding UTF8` 在 5.1 写 BOM、hook-form.mjs 不剥 BOM（实测 rc 2），凡「写完再调 hook-form」的 ps1 路径在 5.1 都会停。

**Why:** #129 那轮测试 23/23 绿、15 个突变杀 11 个，剩下四个与无 jq 指引都是手工打出来的。
**How to apply:** 安装器合并 / 同步 / dry-run 模拟类改动按上面顺序攻；相关 [[pattern_registration-form-dual-support]]、[[installer-and-selfcheck-attacks]]。
