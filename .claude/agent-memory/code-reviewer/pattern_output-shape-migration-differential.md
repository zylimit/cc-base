---
name: pattern_output-shape-migration-differential
description: 审 hook 输出形态迁移（纯文本 stdout → 嵌套 JSON、攒行后 finally 统一出口、放行时把 stderr 的话再交一行 stdout JSON）的固定攻法：新旧对拍 + 载荷 sha + 抛错突变 + 写失败三探
metadata:
  type: feedback
---

hook 只改「输出包装」不改内容时，别读代码判等价，直接新旧对拍。
**Why:** 2026-11-04 审 session-rules-banner 改嵌套 JSON，8 个场景（marker × fast × compact/resume × off × 空/坏 stdin）对拍一次就钉死了静默规则与顺序，比逐行推理快且有证据。2026-12-08 审 #155（pre-commit-check 放行转交）同法一轮覆盖五个场景 + 写失败 + 崩溃注入。
**How to apply:**
- `git show HEAD:<hook>` 落 scratchpad，旁边 `cp -r hooks/lib` 让相对 import 能跑；同一沙箱同一 stdin 跑新旧，比 rc / 字节 / 行数；每个场景新旧各建一个仓，比 stderr 前先把夹具目录名替换掉（node --check 会打绝对路径）。
- 载荷比对：新的取 additionalContext、旧的去尾换行，各 sha1——字节差应恰好是包壳长度 + 内部换行转义数。
- `try{攒}finally{flush}` 结构：sed 在中段插 `throw`，看「已攒的照出 + stderr 有 fail-open 诊断 + rc 0」与旧版「先 out 再抛」是否一致；空 lines 必须零字节。
- 放行转交（stderr 的话再交 stdout JSON）额外四攻：① 截断阈值 N+1 处量长度——头尾各 K 加标记反而比原文长（601 字截成 620），按需求存疑报；② 上游有按 UTF-16 `.slice(0,n)` 截的话，stderr 落成 U+FFFD、JSON 里是 `\udXXX` 孤立代理项，两路不再一字不差，修法 `toWellFormed()`；③ 触发判据只 test 子串（如 /git\s+commit/）时，grep 之类非提交命令也跑闸并转交，fast 档给 AI 一句「不拦本次 commit」；④ 写失败三探：`>&-`、`| true`（EPIPE）、300KB 载荷慢读者（node spawn 与 bash 管道各一），看 rc 不变、stderr 字节不变、JSON 不断。
- 测试侧辅助函数（如 ctxof）喂空串 / 纯文本 / 顶层形态三种，确认都走不到假绿；顺带查静默场景有没有被锁（常常没锁）。
