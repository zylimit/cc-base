---
name: hook-relay-tests
description: 钩子放行时把话转交给 AI 与人（#162 test-hook-relay）的夹具坑与验牙入口——空真比较、Stop 去重与自动升档、kill-dev-ports 端口、空输入、zsh 不切词
metadata:
  type: feedback
---

- **「两边相等」比较先判一边在场**：转交向量里「systemMessage 与 additionalContext 是同一段话」写成 `M===C`，没 JSON 时两边都是 undefined 照样打 y；加 `typeof C=="string"&&` 后每一项才各自有牙（2026-12-08）。**How to apply:** 向量里每个 y 都拿「这次根本没输出」再想一遍。
- **Stop 两道（stop-gate / three-file-sync-gate）每条用例开新夹具**：提醒档按清单签名一小时去重，同一夹具第二次停就静默。夹具里没提交的 `.claude/harness/**` 会触发治理面升档，把 stop-gate 从 advise 抬成 strict 真拦——stop-gate 用非 git 目录夹具，three-file 夹具先把 .claude 提交；顶上 `export GIT_CEILING_DIRECTORIES=$TMP` 防夹具认到外层仓。
- **kill-dev-ports 夹具的 CC_DEV_PORTS 用 `env VAR=… node` 显式传**：传丢了它按默认表去 `kill -9` 本机 3000/3001/4173/5173/8080 上的进程。
- **io.readStdinJson 把空输入回成 {}**，而 #162 契约把空输入算「读不懂、只给人看」——实现拿它判 stop_hook_active 就会在空输入时转交；test-hook-relay 第 12 条守着（emptyok 变异实测只红这条）。
- **验牙入口**：test-hook-relay.sh 收 `$1` 当被测 hooks 目录，整拷 hooks/ 打候选（`process.on('exit')` 里转交、Stop 懒读 stdin、tier 两句改走 say）带 MUT，12 种变异各红在预测那几条（loop→11/15、emptyok→12、blockctx→13、relay2→3、silentemit→16、tierstderr→8 等）；候选脚本只放 scratch。
- **Bash 工具的壳是 zsh**：`for t in $T` 不按空格切词、整串当一个词，批量 A/B 第一次只跑成一套、其余 cd 失败；要包进 `bash <<'EOF' … EOF` 或写死列表。
- **候选修复的老套 A/B 进容器跑**：Mac 上 hooks-node / three-file-sync-gate / tier / hook-form / hooks-settings 五套在原样 HEAD 上就半路断（BSD sed `invalid command code f` 等），两边同断等于没比；容器里 15 套 A/B 只红 test-hooks-node TD-1——它锁 tdd-gate 提醒档「stdout 空」，与 #162 契约正面冲突；报需求存疑后主 Agent 在契约第 50 行加例外，TD-1 由测试员改成断言一行 JSON（HEAD 上只红它、候选上绿、twolines 变异只红它，2026-12-08）。
- **审查员拿突变打穿过原来 16 条，补的四条夹具**（2026-12-08，第 17～20 条）：stop_hook_active 只认布尔 false（`{}`、字符串 "false" 只给人）；strict 连拦满次放行要预置 `.claude/.stop-gate-strikes` 两行 `sig=<sha256(清单排序后按 \n 连)>` / `count=3`；「引擎包未装」= `.needs-review` 写 clean + catalog 在 + 无 harness/ext；钩子崩溃 = CLAUDE_PROJECT_DIR 指向普通文件（ENOTDIR），cwd 另找目录。验牙两刀：io.mjs 的 `=== false` 改 `!== true` 只红 17，runFailOpen 崩了也 relaySaid 只红 20。
- 相关：[[threshold-and-quiet-assertions]]（#155 那套两路分开落盘、按字节判空）、[[red-lock-test-writing]]
