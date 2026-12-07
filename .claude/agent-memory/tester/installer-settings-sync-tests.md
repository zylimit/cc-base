---
name: installer-settings-sync-tests
description: 给 setup.sh / setup.ps1 的 settings.json 合并与 dry-run 计划写回归的踩点——base 装一次 cp -a 造老项目、只缺 jq 的 PATH、ps1 点名行的 stderr 陷阱、状态行归一要 python3、变异驱动
metadata:
  type: project
---

#129 那套（test-setup-settings-sync.sh，2026-12-08）的写法与踩点。

- **造老项目**：每臂先真装一个 base，夹具一律 `cp -a` base 再用 node 改 settings.json（Windows 上不一定有 jq，ps1 臂要吃同一份夹具）；sh 臂十几次安装整套约 26s，容器里跑。
- **只缺 jq 的 PATH 很便宜**：把 PATH 各目录的条目逐个软链进 mktemp 目录、跳过名叫 jq 的，再 `(PATH=$NJ; command -v jq)` 自证真藏住了；不到一秒，setup.sh 就走无 jq 那条路。
- **setup.ps1 的提示全走 Write-Host（`pwsh -File` 下落 stdout）**：规则要 stderr 的点名行在 ps1 只能用 `[Console]::Error`；正向断言只看 stderr，「不再点名」那条负向检查要把 stdout 一起并进来，否则实现者用 Write-Host 时它恒绿空转。
- **状态行归一靠 fix-platform.sh，它只在有 python3 时跑**：dry-run 计划类断言对 statusLine 夹具写「skip ⇔ 真装后 JSON 不变」，别写死 update，没 python3 的机器上会假红。
- **run-all 不在 Windows 格跑**，这类 `.sh` 套的 ps1 臂只在 ubuntu 格真跑（runner 自带 pwsh 与 jq，两臂对拍也只在那里跑）；派单说「windows 格也真跑」时要顶回去写明。
- **变异驱动**：python3 `str.replace` 按唯一锚点给副本的 setup.sh 打补丁，或在 `merge_settings` 那行后插一行 `node /mut/x.cjs <目标 settings> <模板>` 后处理——天真修法（整组 matcher 改模板值）、一刀切删空组、不幂等、乱认用户条目都这样造，脚本放 scratchpad 只读挂进容器；八九个变异前台跑会超 180s 被挪后台，直接 run_in_background。
- **一条规则里的每个动作都要各有一个夹具**：审查员对修好的 setup.sh 打 15 个单点突变，活下来的 4 个全是「同一条规则的另一半」——R2 拿空的组删了、拿空的事件没人守；`""` 与没写 matcher 没区分；R3 改值删键守了、补键没守；R5 排序守了、去重没守。写之前先把规则拆成动词清单逐个配夹具，交付后拿审查员的突变清单当靶子补最省事。
- 相关：[[cc-base-testing-infra]]、[[red-lock-test-writing]]
