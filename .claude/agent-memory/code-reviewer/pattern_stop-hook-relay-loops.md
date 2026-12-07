---
name: pattern_stop-hook-relay-loops
description: 审 Stop 钩子把提醒交给 AI（additionalContext 让对话接着走）的固定攻法：stop_hook_active 输入矩阵、同夹具连停序列、无去重出口、共用 say() 渗进别的钩子
metadata:
  type: feedback
---

Stop 的 additionalContext 就是多一轮。「每次停下最多多一轮」要按出口逐条用序列证，只看 stop_hook_active 判断式不够。
**Why:** 2026-12-08 审 #162，判断式与契约逐字对上、16 条测试全绿；同夹具连喂 F,T,T,T,T 才看出：连拦满次数的放行句先清计数再交给 AI，接着走的几轮被同一闸再拦 3 次；引擎包未装、设计详述同步两条出口没去重，每个用户回合多一轮；档位层改走共用 say() 后，范围外的转交钩子和去重静默路径 stdout 也出了一行。
**How to apply:**
- 输入矩阵 A/B 对拍：false / true / 缺 / "false" / 1 / 0 / null / [] / [{…}] / "x" / 空 / 截断 / BOM / __proto__ / `<&-` / tty（`script -qec`）/ 5MB / node spawn 慢喂。只许 false 转交，其余与 HEAD 逐字节同。
- 每条只提醒出口列「去重？清计数？」：没去重的，宿主不置 true 就死循环，置 true 也是每回合一轮；预置计数文件到上限再喂 false，看放行后会不会重拦。
- 共用输出模块改动后，范围外钩子和去重静默路径各造一次「档位层出声」（PATH 只放 node 软链、profile 删登记）。
- 测试用突变去打：缺字段当 false、崩了也转、Stop 并入档位话、Stop 截头尾、exit 2 也转。突变没被杀，说明对应条款没有测试锁住。
- 改了 hooks 就在 B 副本跑 doctor.sh：FRAMEWORK-MANIFEST.txt 没重出会逐条 SHA 不符（往次提交都带它）。

相关：[[pattern_output-shape-migration-differential]]、[[dedup-state-and-wrapper-check]]
