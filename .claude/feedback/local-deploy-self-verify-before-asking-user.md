---
type: feedback
description: 页面部署在本机（rog-ts 8765）后出问题，先自己在本机用真实浏览器复现核查，再向用户要信息；说「本机没有 X / 做不到」之前先查清为什么失败——装没装、起没起、有没有别的入口（WSL 先查 /mnt/c 下的 Chrome / Edge，用 Windows Chrome + CDP 实点验证；这台 Mac 的 Docker 是 OrbStack，连不上先 orbctl start）
created: 2026-11-13
updated: 2026-12-07
graduated: true  # 2026-11-22 部分毕业（只收通用半句）→skills/release-builder/SKILL.md [部署验收三件套] 第 3 条、skills/dev-builder/SKILL.md [Phase 完成度判断] 第四步；WSL + Windows Chrome + CDP 的具体做法是那台机器的环境细节，留在本条。2026-12-07 第三次触发换了机器、换了工具，「说本机没有 / 做不到之前先查清」不只是 WSL 的环境细节，这一半（第 7 条）2026-12-07 经用户「都照办」毕业→.claude/CLAUDE.md 铁律 3「说本机没有 / 做不到之前同样先查」
source_skill: release-builder（第三次触发在 dev-builder 验收跑回归时）
scope: 部署在主 Agent 所在机器（rog-ts，WSL2，Docker 8765）的页面或服务出现用户可见问题时的排查；部署后的 live 冒烟；第 7 条另管任何要说「本机没有某工具 / 某环境起不来 / 这一步做不了」的时候，不限部署与浏览器
exceptions: 问题只在用户自己的设备或网络上才出现（如用户端 VPN、浏览器扩展）且本机确实复现不了；此时只向用户要一个最轻的动作，并说明为什么本机做不了。工具查过确实没有、也装不上时照实说，同时写明查过哪几处
supersedes: none
applied_to: 2026-11-22 skills/release-builder/SKILL.md [部署验收三件套] 第 3 条、skills/dev-builder/SKILL.md [Phase 完成度判断] 第四步（有交互的页面自己用真实浏览器点，不推给用户；真没有浏览器引擎报「交互验证缺席」）；2026-12-07 第三次只在会话里改正（orbctl start 起 OrbStack 后跑了 Linux 全量回归），全局 ~/.claude/CLAUDE.md「这台 Mac」一段的 Docker 行写明 OrbStack 与 `orbctl start`，progress.md Notes 2026-12-07 记了做法，第 7 条通用半句进 .claude/CLAUDE.md 铁律 3（用户 2026-12-07「都照办」）
origin: OFR-ARIANE-claude
---

# 本机部署的页面出问题，先自己查清再问用户；说本机「没有 / 做不到」之前先查清为什么

**问题描述**：Workload Forecast 改动部署到本机 8765 后，用户截图反馈：切「By week / Custom range」表格没变化，页面左上红字「Cannot reach the server.」，并问 UCI / Subcon 两列为什么是空的。主 Agent 查了服务器日志（带日期参数的请求没到服务器），在旁路实例和 8765 上用 curl 验证接口正常，然后回复「这台机器上没有浏览器，我没法在这边复现」，请用户自己在地址栏粘贴接口地址、按 F12 看 Network 报错。用户回了一张地址栏为 100.126.228.14:8765/forecast 的截图，原话：「这不是就是你本机吗」。此后主 Agent 才去装无头浏览器复现，只在 Linux 侧找浏览器，装 playwright 的 Linux chromium 在 rog-ts 上启动卡住或崩溃，试了六轮没成功，超过用户此前定的「卡住最多 5 轮」。

**第二次触发（同一轮会话稍后）**：主 Agent 在回复里又写了「这台机器上没有能用的浏览器，部署后的点击我自己验不了，要请你打开过目」。用户原话：「你这台机器是windows WSL，怎么可能没有浏览器」。主 Agent 随后实查：rog-ts 是 WSL2（networkingMode=mirrored，WSL interop 开着），Windows 侧有 Chrome（/mnt/c/Program Files/Google/Chrome/Application/chrome.exe）和 Edge（/mnt/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe）。从 WSL 直接启动 Windows 的 chrome.exe，在 WSL 里用 playwright-core 连上去，实点 8765 预测页的「4 weeks earlier」，带 from / to 的请求 200、表格换了周，没有报错。

**第三次触发（2026-12-07，cc-base 本仓，换到了 Mac）**：验收人读文档 Phase 5 的改动，要在 Linux 容器里跑全量回归。主 Agent 跑 `docker info`，报连不上 `~/.orbstack/run/docker.sock`（failed to connect to the docker API），就回复用户 Docker 没开、做不了 Linux 全量回归，CI 结论记「未知」。用户原话：「本机有办法搞Docker，你好好看看」。实查：`/usr/local/bin/docker` 是指向 /Applications/OrbStack.app 的软链，`orbctl`、`orb` 也在 /usr/local/bin，OrbStack 装着、只是没起；`orbctl start` 之后 Docker 就能用。报错路径里本来就写着 .orbstack，全局 CLAUDE.md 的环境信息也写着「Docker 可用」。随后跑的 Linux 全量回归里，Mac 上那 22 条失败一条都没有，倒冒出一条只在 Linux 出现的失败（根目录残留文件误伤 ui-slop-scan U1，见 git-diff-empty-output-ambiguous-for-new-files.md 第二次触发）——停在「做不了」，这两件事都不会知道。

**触发场景**：本机（rog-ts 8765）部署后，用户报告页面交互问题；curl 只能证明接口，证明不了页面行为。同时部署后没有在浏览器里打开过预测页，只核了镜像、接口版本和 JS 内容，交互问题是用户先发现的。第二次是同一结论换了说法：只在 Linux 侧找浏览器，找不到就判定「没有浏览器」，没查 WSL 能调用的 Windows 侧浏览器。第三次是同一个毛病换了机器和工具：一次连接失败就判定「Docker 没开、做不了」，没去看报错里点名的 OrbStack 起没起。

**教训/建议**：
1. 部署在本机的页面出问题，先在本机把能做的复现和核查做完，包括用真实浏览器点一遍，再向用户要信息；不要让用户去按 F12、粘地址。确实需要用户配合时，只要一个最轻的动作，并说明为什么本机做不了。
2. 在 WSL 机器上说「没有浏览器」之前，先查 /mnt/c 下的 Chrome / Edge。真正的缺口是只在 Linux 侧找浏览器，没想到 WSL 可以直接调用 Windows 的浏览器；Linux 侧 playwright chromium 起不来不等于没有浏览器。
3. 本机部署后的页面交互用 Windows Chrome + CDP 实点验证，不交给用户。做法（2026-11-13 实测通过）：从 WSL 启动 Windows 的 chrome.exe，参数 `--headless=new --remote-debugging-port=9333 --user-data-dir=<Windows 临时目录下的专用目录>`；在 WSL 里用 playwright-core 的 `chromium.connectOverCDP('http://127.0.0.1:9333')` 驱动，可点页面、看请求、截图。
4. 两个要点：① 从 Windows 浏览器访问本机服务要用 http://127.0.0.1:8765，用本机 Tailscale 地址 100.126.228.14 会超时（ERR_CONNECTION_TIMED_OUT）；② 这类命令要在命令沙箱之外跑。
5. 部署后的 live 冒烟，对有交互的页面要用浏览器实际点过，不能只核镜像、接口版本、JS 内容。
6. 排查卡住仍受「同一项最多 5 轮」约束（见 subagent-stuck-item-cap-5-rounds.md），超了就停下报告，不连试第六轮。
7. 说「本机没有 X / 起不来 / 这一步做不了」之前，一次失败只当线索，不当结论：先读报错——里面的路径、套接字、程序名常常已经说明装的是什么（.orbstack 的套接字就是 OrbStack 没起）；再查 `command -v`、`docker context ls`、/Applications（WSL 查 /mnt/c）这类入口；能起就起，起了接着把原来的事做完。环境说明写着「可用」而实测连不上，先按「没起」查，不按「没有」报。查过确实没有，照实说，并写明查过哪几处。

**适用范围与例外**：本机部署的页面或服务，出问题时按本条先自查；问题只在用户设备或网络上才出现、本机确实复现不了时不适用，那时只问一个最轻的动作并说明原因。第 2、3 条针对 WSL 环境；非 WSL 的 Linux 机器不适用，环境未说明时先查清。第 7 条不分机器、不限部署：任何要说本机缺某工具、某环境起不来的时候都按它来。

**本次落地**：pending——主 Agent 未传入已落地的改变（本次只传入了实测通过的做法，未说明已改哪个产物）。落点建议：release-builder / deployer 的 live 冒烟段补一句「有交互的页面须用浏览器实际点过；WSL 机器用 Windows Chrome + CDP（做法与 127.0.0.1 要点见本条）」；原先「无头浏览器环境缺口」的 TODO 不必再立，已有可用路径。本体未改，待用户拍板。

2026-12-07 第三次：会话里当场改正——`orbctl start` 起了 OrbStack，建了测试镜像，跑了 Linux 全量回归。没动的：全局 ~/.claude/CLAUDE.md 环境信息「Docker 可用」一行还没写明 OrbStack 与 `orbctl start`；progress.md 没记；第 7 条通用半句没进任何 skill / rule——这三处当天都补上了：全局 CLAUDE.md 那一行写明 OrbStack 与 `orbctl start`，progress.md Notes 2026-12-07 记了怎么在容器里跑回归，第 7 条通用半句经用户「都照办」进了 .claude/CLAUDE.md 铁律 3。
