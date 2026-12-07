---
name: threshold-and-quiet-assertions
description: 阈值类与零输出类断言的参照怎么取、哪里会假绿（基线被被测缺陷污染、闸起不来、全局忽略表吞夹具），附 doctor 与三文件同步闸两份测试的副本验牙入口
metadata:
  type: feedback
---

- **「退出码与基线相同」的参照取同一夹具差一步的那次，不取套件开头的整仓基线**：test-doctor 的 CLAUDE.md 体积提醒用例起初拿 ① 的 BASE_RC 比，变异「超线判 ✗」在仓里那份自己超线时把 ① 也带成 1，两边同错判绿；改成比「恰好在线上」那次之后，仓里超线与已瘦两种状态都红在该红的那条（2026-12-03 实测）。**Why:** 基线读的若是仓里会变的文件，被测缺陷会顺着它污染参照。**How to apply:** 阈值、软提醒类断言自己搭「线上 / 线下各一份」夹具互为参照；验牙时把「仓里那份在线上 / 线下」两种状态都跑一遍（整拷 .claude 到 scratch 改副本，约 7MB）。
- **「零输出」类断言连退出码一起判，夹具再自证真进了改动集**：闸 import 挂了同样是零输出；本机全局忽略表若写了 .cursor/ 这类目录，未跟踪夹具进不了 git status，零输出成假绿。**How to apply:** 临时仓 `core.excludesFile` 指向空文件，判零输出前先要 `git status --porcelain -uall -- <文件>` 非空。
- **两份测试的副本验牙入口不同**：test-doctor.sh 收 `$1` 当被测 doctor.sh，副本打补丁直接传；test-three-file-sync-gate.sh 不收参数、按 `$0/..` 找 hooks 与 harness——把 hooks/、harness/、tests/<该测试> 三样拷成 `<scratch>/.claude/` 形状再改副本里的 io.mjs（合计约 3MB，十份变异并行半分钟跑完）。
- 比哈希的 sm 要把「取不到哈希」的哨兵（none）当失败：test-pages 的 hx 把清单写到 $TMP/l，正撞夹具目录 L，写失败两边都 none、sm 判 same，「与 31a9824 比」第二栏空过两轮，是主 Agent 从整仓日志的 stderr「Is a directory」抓到的（2026-12-07）；临时文件别用单字母名，跑完查 stderr 为 0 字节、stdout 没有格式外的行。
- **钩子「放行时把话转到标准输出」这类断言，两路分开落盘、按字节判空**（test-commit-hook-relay，2026-12-08）：`>"$P.o" 2>"$P.e"`，「标准输出为空」用 `wc -c` 判，别用 `$(cat)`——它吞末尾换行，只出一个 \n 也读成空；JSON 多字段用 `node -e` 读两份文件再 eval 一个表达式拼 y/n 向量，一条 chk 一行，40 行装得下六条。`[undefined].join("|")` 出空串，GOT 里见 `||` 就是字段缺席。
- **pre-commit-check「生成器起不来」（夹具拿掉 scripts/lib/）那段话 Mac 1357 字、容器 1202 字**（node 版本不同、栈长不同），「不同步」在倒数三十字左右——只留前 600 字就丢了它；报需求存疑后主 Agent 采纳，契约改成头尾各留 300 字、中间换「…（中间略去 K 字，共 N 字）…」（2026-12-08）。候选实现（`process.on('exit', code)` 里 `fs.writeSync(1, …)`）打在临时副本上带 MUT 变异，各红在预期那条（「只留前 600」红第 1、4 条，「尾 299」只红第 4 条）；跑这道钩子的另外六套（readable-commit-hook / hooks-node / gate-audit / collect-feedback / fix-platform / cases/test-harness）容器里 A/B 全绿。
