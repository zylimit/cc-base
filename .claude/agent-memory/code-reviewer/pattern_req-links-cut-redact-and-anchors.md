---
name: pattern-req-links-cut-redact-and-anchors
description: 审「需求 → 模块关联」一类项目判断页（第五期需求关联）的攻法：先截后隐去漏半截密钥、核对清单原样打锚点、照抄值的来源不覆盖全部可挂对象、位置锚点漂移、隐去计数按字符串
metadata:
  type: feedback
---

2026-12-07 审人读文档第五期需求关联（Task 5.5，1 条 HIGH），前三条真复现过：

- **先截后隐去**：标签「头一句截 40 字」在取事实那一层截、出页面再隐去，截口落在口令地址的 `:` 与 `@` 之间或内网地址第三段之后，半截口令、前三段地址上了关联页与模块页，需求规格页照常全隐；build 0、check 0、落盘兜底认不出半截。攻法：凡「截字 / excerpt → 隐去」的，垫字把密钥正好放在截口上。problems 里 `excerpt(JSON.stringify(v))` 同类。
- **核对清单原样**：check 新 kind 的 detail 直接拼取事实那边的 problem 原文，锚点带内网地址时 stdout 与 --json 都打出来，同文件别处都过了隐去。逐个新 kind 看 detail。
- **隐去计数的 key 缺来源下标**：两条关联同一句带地址的依据只记 1 处；对「只记 1 处」的口径分清是同一处重复显示，还是两处同字。
- **照抄值的来源要盖住全部可挂对象**：fp 只由 pending 给，pending 又不列没关联的粗体词条目，第一次挂必是「待复核」（页面解释成「需求改过」）——按需求存疑报。
- **位置锚点（`spec:章#5`）也能挂**：表格、分隔线、段落都收，前面插一块关联就换到别的块上（推断，没跑）。
- 新旧对拍：`git archive HEAD .claude/scripts` 取旧版，同名目录各 build，比页面、check、pending、facts（去掉值为 null 的新键）；挪位置的代码按删掉的每一行在新文件里逐字找。
- 测试比例报两个数：按有效行贴线时看有效字节，超长行能把行数压下去。

**Why:** 合成夹具与 check 全绿，这几类只有垫字造跨截口的密钥、造悬空的带地址锚点、看 check 原始输出才露。
**How to apply:** 先搜全部「截 → 隐去」的先后与 check 新 kind 的 detail，再查照抄值的来源覆盖面，最后新旧对拍。相关：[[pattern-ddl-facts-and-page-redaction]] [[pattern-human-record-checklist-pages]] [[pattern-test-design-scan-and-pages]]

复核两轮补充：**句末也是截口**——口令与 `password=` 的值常带 `!?`，头一句停在那里就切出 `…root:Root!`（build 0、check 0）。截断逐种各造一例：句末、换行、长度、excerpt；段在整块显示的字上找。cutWhole（重叠、码点、lastIndex）与「段里的句末不算」都攻不动：不带判断时与旧正则 20 万例等价，下标按码元对齐。换行落在段里时标签带换行，check 两边压空白所以一致，只改空白只有整页比对抓得到；验核对不空转，就在副本页面改换行之后的字，看字段级的 kind 报不报。
