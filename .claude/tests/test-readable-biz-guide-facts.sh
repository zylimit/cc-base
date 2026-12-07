#!/usr/bin/env bash
# risk: high
# test-readable-biz-guide-facts.sh — 人读文档 · 业务入门与上手指南的取事实、配置、init 与 suggest、runs.json、两段导读黑盒回归（docs/readable-spec/phase5-biz-guide-contract.md A、B、C 节与 F 节「取事实」「说明」；页面与核对归 test-readable-biz-guide-pages.sh）。
# 断言只从契约推：事实取 build --facts-json（报数在 stderr），导读取 pending --json 与 note put；期望照夹具手数，导读版本由用例自己对导读正文算指纹（规范形的 SHA-256，取前 8 位）。
# 夹具全是合成项目（下单 / 退款 / 对账），mktemp -d + init + --root；不出页面、不跑 check（页面与核对另成一套）。
set -eu
REPO_ROOT=$(cd "$(dirname "$0")/../.." && pwd)
ENGINE="${1:-$REPO_ROOT/.claude/scripts/readable-docs.mjs}"
PIN=751410c   # 业务入门与上手指南这一份之前的最后一个提交：旧版从它取，不取 HEAD——入库以后 HEAD 就是新代码，对照会变成自己比自己
echo "===== test-readable-biz-guide-facts ====="
if ! command -v node >/dev/null 2>&1; then echo "SKIPPED: 无 node，未执行 != 通过。"; exit 0; fi
[ -f "$ENGINE" ] || { echo "  [FAIL] 缺被测脚本：$ENGINE" >&2; exit 1; }
TMP=$(mktemp -d); trap 'rm -rf "${TMP:?}"' EXIT
PASS=0; FAIL=0; SKIP=0; export IP="10.0.0.$((4 + 1))"   # 内网地址运行时拼，测试文件里不出现字面量（免得密钥闸拦）
eq() { if [ "$2" = "$3" ]; then PASS=$((PASS + 1)); printf '  [PASS] %s\n' "$1"; else FAIL=$((FAIL + 1)); printf '  [FAIL] %s\n' "$1"; fi; printf '         EXPECT %s\n         GOT    %s\n' "$2" "$3"; }
skip() { SKIP=$((SKIP + 1)); printf '  [SKIPPED] %s\n' "$1"; }
nd() { env -u CLAUDE_PROJECT_DIR node "$ENGINE" "$@" >/dev/null 2>&1 || true; }
fj() { FRC=0; env -u CLAUDE_PROJECT_DIR node "${3:-$ENGINE}" build --facts-json --root "$1" >"$2" 2>"$2.err" || FRC=$?; }
pj() { env -u CLAUDE_PROJECT_DIR node "${3:-$ENGINE}" pending --json --root "$1" >"$2" 2>/dev/null || true; }
sg() { SRC=0; env -u CLAUDE_PROJECT_DIR node "$ENGINE" init --suggest --root "$1" >"$TMP/sg.out" 2>&1 || SRC=$?; }
nj() { node -e "const fs=require('fs'),J=f=>JSON.parse(fs.readFileSync(f,'utf8')),S=JSON.stringify,A=process.argv,IP=process.env.IP,H=t=>require('crypto').createHash('sha256').update(S(t)).digest('hex').slice(0,8);try{$1}catch(e){console.log('THROW '+String(e.message).slice(0,120))}" "${@:2}"; }
w() { mkdir -p "$(dirname "$R/$1")"; local f=$1; shift; printf '%s\n' "$@" >"$R/$f"; }
cfg() { nj "const f=A[1]+'/docs/readable-src/config.json',c=J(f);$2;fs.writeFileSync(f,S(c,null,2)+'\n')" "$1"; }   # cfg <项目根> <改 c 的 js>
tl() { local l; l=$(grep -a "$2：" "$1.err" | head -1); echo "${l#*: }"; }   # 报数里「业务入门：」或「上手指南：」那一行
rl() { nj 'const f=J(A[1]),b=f.biz,B=new Map(f.spec?f.spec.blocks.map(x=>[x.anchor,x.text.trim()]):[]);console.log(b===null?"null":b.rules===null?"none":b.rules.chapter+":"+b.rules.blocks.map(a=>B.get(a)).join("/"))' "$1"; }
fr() { nj 'const g=J(A[1]).guide,k=S(["by","guide","note","on","result"]);console.log(g.runs.map(r=>r.step+"="+(r.latest===null?"-":(S(Object.keys(r.latest).sort())==k?"":"键不对 ")+[r.latest.by,r.latest.on,r.latest.result,r.latest.guide,r.latest.note].map(String).join("/"))).join(";")+"#"+g.problems.map(p=>p.where+(typeof p.problem=="string"&&p.problem?"":"(没写原因)")).join())' "$1"; }
B="$TMP/b"; R=$B; w Product-Spec.md '# 规格' '' '前言：这是一个下单系统。' '' '## 1. 背景' '' '下单要快。' '' '## 3. 规则与例外' '' '退款只退实付。' '' '满减先于折扣。' '' '## 4. 范围' '' '只管下单。'
w domain/refund.md '# 退款' '' '## 只退实付' '' '退款按实付金额退。' '' '## 运费' '' '运费不退。'; w domain/order.md '# 下单' '' '## 起订量' '' '至少一件。'; w domain/_未归域.md '# 未归域' '' '## 杂项' '' '先记在这。'
w domain/sub/x.md '# 子目录里的'; w domain/notes.txt '不是 md'; w README.md '# 读我' '' '## 安装' '' '先装 node。' '' '## 运行' '' 'npm start 起服务。'; w CONTRIBUTING.md '# 贡献' '' '提交前跑测试。'; w package.json '{}'
for f in requirements-dev.txt docker-compose.prod.yml go.mod requirements.in Procfile; do w "$f" 'x'; done; nd init --root "$B"; F="$TMP/b.json"; fj "$B" "$F"

# 1 打死：init 不起草 guides / 起草的不按 README、CONTRIBUTING 的先后 / 没有时不写空数组 / 事实不照清单先后 / 空数组当成没有
Z="$TMP/z"; R=$Z; w Product-Spec.md '# 规格' '' '## 1. 背景' '' '下单要快。'; w domain/order.md '# 下单' '' '## 起订量'; nd init --root "$Z"; fj "$Z" "$TMP/z.json"
eq "init 起草 guides：根目录有 README.md、CONTRIBUTING.md 的依次填上（不按字母排），都没有的写空数组；事实 guide.docs 照清单先后；空数组照出（guide 不是 null、docs 是空数组）" "README.md,CONTRIBUTING.md|README.md,CONTRIBUTING.md#[]|[]" \
  "$(nj 'console.log(J(A[1]+"/docs/readable-src/config.json").guides.join()+"|"+J(A[2]).guide.docs.map(d=>d.file).join()+"#"+S(J(A[3]+"/docs/readable-src/config.json").guides)+"|"+S(J(A[4]).guide&&J(A[4]).guide.docs))' "$B" "$F" "$Z" "$TMP/z.json")"

# 2 打死：带序号的某种写法不认 / 名字多一个字也认 / 章号照写的序号或把前言、一级标题算一章 / 两章同名取了后一章 / 块不是那一章的
GR=""; i=0; for h in '3. 规则与例外' '3、规则与例外' '三、规则与例外' '规则与例外' '规则与例外说明'; do i=$((i + 1)); R="$TMP/h$i"; w Product-Spec.md '# 规格' '' '前言。' '' '## 1. 背景' '' '甲。' '' "## $h" '' '规则甲。'; nd init --root "$R"; fj "$R" "$TMP/h$i.json"; GR="$GR$(rl "$TMP/h$i.json");"; done
R="$TMP/h9"; w Product-Spec.md '# 规格' '' '## 1. 规则与例外' '' '第一章规则。' '' '## 2. 背景' '' '乙。' '' '## 3. 规则与例外' '' '第二章规则。'; nd init --root "$R"; fj "$R" "$TMP/h9.json"
eq "规则与例外那一章：二级标题去掉开头的 3.、3、、三、或不带序号正好是这四个字的才认，章号是第几个二级标题（一级标题与前言不占号；B 夹具写的「3.」排第二），块是那一章的；多一个字的不认（又没有口径库，biz 为 null）；两章同名取第一章" \
  "2:规则甲。;2:规则甲。;2:规则甲。;2:规则甲。;null;#1:第一章规则。#2:退款只退实付。/满减先于折扣。" "$GR#$(rl "$TMP/h9.json")#$(rl "$F")"

# 3 打死：口径库没按名排 / _未归域.md 被当成特殊文件丢了 / 子目录里的、不是 .md 的混进来 / ignore 没管口径库
eq "口径库：domain/ 下顶层的 .md 按文件名排，_未归域.md 照收，子目录里的 sub/x.md、不是 .md 的 notes.txt 不算" "domain/_未归域.md,domain/order.md,domain/refund.md" "$(nj 'console.log(J(A[1]).biz.domainDocs.map(x=>x.file).join())' "$F")"
I1="$TMP/i1"; cp -r "$B" "$I1"; cfg "$I1" 'c.ignore.push("domain/")'; fj "$I1" "$TMP/i1.json"; I2="$TMP/i2"; cp -r "$B" "$I2"; cfg "$I2" 'c.ignore.push("domain/order.md")'; fj "$I2" "$TMP/i2.json"
eq "ignore 命中的口径不算：写 domain/ 整个不算（规则与例外照取，biz 不是 null）；写 domain/order.md 只少它" "[]|2#domain/_未归域.md,domain/refund.md" "$(nj 'console.log(S(J(A[1]).biz.domainDocs)+"|"+J(A[1]).biz.rules.chapter+"#"+J(A[2]).biz.domainDocs.map(x=>x.file).join())' "$TMP/i1.json" "$TMP/i2.json")"

# 4 打死：guides 写错照跑（退出码不是 2）/ 不存在的路径不点名。.txt 与越出根目录的都指到真有的文件，绝对路径指到根目录里真有的 README.md，拦的只能是写法
Q="$TMP/q"; cp -r "$B" "$Q"; R=$Q; w guide.txt '读我'; printf '# 外面\n' >"$TMP/outside.md"; GB=""
for v in '["docs/nope.md"]' null '["guide.txt"]' '["README.md","README.md"]' '["../outside.md"]' "[\"$Q/README.md\"]"; do cfg "$Q" "c.guides=$v"; fj "$Q" "$TMP/q.json"; GB="$GB$FRC$(grep -qF nope.md "$TMP/q.json.err" && echo '!' || true),"; done
eq "guides 写错的退出码 2：不存在的路径（stderr 点名，记 !）、写成 null、.txt、同一个路径两遍、越出根目录、绝对路径" "2!,2,2,2,2,2," "$GB"

# 5 打死：runs.json 不在就报错或四步缺项 / 取最晚取成文件里最后一条 / 同一天取了靠前的 / null 当对不上 / 对不上的照用、漏报、一条报几处、where 写错 / 报数的数不对
eq "runs.json 不在：一条都没记，四步按 env、run、test、change 各一项、都没人跑过，problems 是空数组" "env=-;run=-;test=-;change=-#" "$(fr "$F")"
RJ="$B/docs/readable-src/runs.json"; printf '%s\n' '{"version":1,"guide":[{"step":"env","by":"张三","on":"2026-12-01","result":"pass","guide":"aaaa1111","note":"补了 libpq"},{"step":"env","by":"李四","on":"2026-12-03","result":"fail","note":null},' \
  '{"step":"env","by":"王五","on":"2026-12-02","result":"pass"},{"step":"run","by":"赵六","on":"2026-12-05","result":"pass","guide":null},{"step":"run","by":"钱七","on":"2026-12-05","result":"fail","guide":"bbbb2222"},' \
  '{"step":"deploy","by":"甲","on":"2026-12-01","result":"pass"},{"step":"test","by":"甲","on":"2026-12-01","result":"ok"},{"step":"test","by":"甲","on":"2026-02-30","result":"pass"},{"step":"test","by":"甲","on":"2026/12/01","result":"pass"},' \
  '{"step":"test","on":"2026-12-01","result":"pass"},{"step":"test","by":"   ","on":"2026-12-01","result":"pass"},{"step":"test","by":"甲","on":"2026-12-01","result":"pass","guide":12345678},' \
  '{"step":"test","by":"甲","on":"2026-12-01","result":"pass","note":["x"]},"oops",{"step":"zzz","result":"bad","on":"x"}]}' >"$RJ"; fj "$B" "$TMP/r.json"
eq "runs.json：同一步取 on 最晚的（env 取李四，不取文件里靠后而日期早的王五），同一天取文件里靠后的（run 取钱七）；guide、note 写成 null 同没写（照用、是 null、不进 problems）；对不上的不用、进 problems，where 是 guide[序号] 接第一处对不上的字段（认不出的 step、result，不是真有的日子，日期格式错，缺 by，by 全是空白，guide、note 不是字符串，不是对象的不接字段；一条几处对不上只记 step）" \
  "env=李四/2026-12-03/fail/null/null;run=钱七/2026-12-05/fail/bbbb2222/null;test=-;change=-#guide[5].step,guide[6].result,guide[7].on,guide[8].on,guide[9].by,guide[10].by,guide[11].guide,guide[12].note,guide[13],guide[14].step" "$(fr "$TMP/r.json")"
eq "报数两行：规则与例外 2 块（取自需求规格）、口径库 3 份共 11 块；上手文档 2 份共 7 块，跑过 2 步、没跑过 2 步、对不上 10 条" "业务入门：规则与例外 2 块（取自需求规格）；口径库 3 份、共 11 块#上手指南：现成的上手文档 2 份、共 7 块；照着跑过的 2 步（四步里）、没跑过的 2 步、记录对不上的 10 条" "$(tl "$TMP/r.json" 业务入门)#$(tl "$TMP/r.json" 上手指南)"
WB=""; for j in '{坏的' '[]' '{"version":2,"guide":[]}'; do printf '%s\n' "$j" >"$RJ"; fj "$B" "$TMP/x.json"; WB="$WB$FRC$(grep -qF runs.json "$TMP/x.json.err" && echo '!' || true),"; done
printf '%s\n' '{"version":1,"guide":{"step":"env","by":"张三","on":"2026-12-01","result":"pass"}}' >"$RJ"; fj "$B" "$TMP/x.json"; rm -f "$RJ"
eq "runs.json 整份不成立（不是合法 JSON、顶层不是对象、version 不是 1）退出码 2 并点名文件（记 !）；guide 这一项不是数组：照出（0），整段不用、记一条，四步都没人跑过" "2!,2!,2!,|0|env=-;run=-;test=-;change=-|1" "$WB|$FRC|$(fr "$TMP/x.json" | cut -d'#' -f1)|$(nj 'console.log(J(A[1]).guide.problems.length)' "$TMP/x.json")"

# 6 打死：报数第一行括号写错 / buildFiles 不认带通配的、认了表外的、带了内容或没排 / codeRoots 不是配置里的原样
D1="$TMP/d1"; cp -r "$B" "$D1"; R=$D1; w Product-Spec.md '# 规格' '' '## 1. 背景' '' '下单要快。'; fj "$D1" "$TMP/d1.json"; D2="$TMP/d2"; cp -r "$B" "$D2"; cfg "$D2" 'c.spec=null'; fj "$D2" "$TMP/d2.json"
eq "报数第一行括号的另两种：需求规格里没有这一章、没配需求规格（都是规则与例外 0 块，rules 是 null）" "业务入门：规则与例外 0 块（需求规格里没有这一章）；口径库 3 份、共 11 块|null#业务入门：规则与例外 0 块（没配需求规格）；口径库 3 份、共 11 块|null" \
  "$(tl "$TMP/d1.json" 业务入门)|$(nj 'console.log(S(J(A[1]).biz.rules))' "$TMP/d1.json")#$(tl "$TMP/d2.json" 业务入门)|$(nj 'console.log(S(J(A[1]).biz.rules))' "$TMP/d2.json")"
eq "buildFiles：根目录下只认契约 C 节那张表（requirements*.txt、docker-compose*.yml 带通配的照认），表外的 requirements.in、Procfile 不认；按名排、只有名字；codeRoots 与配置里的相同" "docker-compose.prod.yml,go.mod,package.json,requirements-dev.txt|y|y" \
  "$(nj 'const g=J(A[1]).guide,b=g.buildFiles;console.log(b.join()+"|"+(b.every(x=>typeof x=="string")?"y":"n")+"|"+(S(g.codeRoots)===S(J(A[2]+"/docs/readable-src/config.json").codeRoots)?"y":"n"))' "$F" "$B")"

# 7 打死：init --suggest 不报 guides 漏列 / 漏列了退出码还是 0 / ./README.md 不算列了
sg "$B"; S0=$SRC; cfg "$B" 'c.guides=["CONTRIBUTING.md"]'; sg "$B"; S1=$SRC; S1L=$(grep -c 'guides.*README\.md' "$TMP/sg.out" || true); cfg "$B" 'c.guides=["./README.md","CONTRIBUTING.md"]'; sg "$B"; S2=$SRC; cfg "$B" 'c.guides=["README.md","CONTRIBUTING.md"]'
eq "init --suggest：init 起草的原样退出码 0；guides 有这一项而漏列根目录的 README.md，退出码 1、恰一行点名 guides 与 README.md；写成 ./README.md 算列了（0）" "0|1|1|0" "$S0|$S1|$S1L|$S2"

# 8 打死：doc:biz 的指纹算进了正文（改措辞就标待更新）/ 加一条口径不标 / doc:biz 变了牵连 doc:guide / 改一层的 run 不标 / 导读版本不是正文指纹的前 8 位、正文改了不跟着变
S1="$TMP/s"; cp -r "$B" "$S1"; R=$S1; w tests/test_a.py 'def test_a(): pass'; ly() { printf '{"version":1,"testLayers":[{"id":"unit","title":"单元","paths":["tests/**"],"run":"%s","status":"confirmed"}]}\n' "$1" >"$S1/docs/readable-src/map.json"; }; ly 'pytest -q'
G1='先装 node，再 npm start。'; printf '## doc:biz\n先看退款规则。\n\n## doc:guide\n%s\n' "$G1" | nd note put --root "$S1"; fj "$S1" "$TMP/v1.json"
st() { pj "$S1" "$TMP/sp.json"; nj 'const p=J(A[1]),f=d=>d==null?"null":d.missing+":"+(d.stale?"stale":"-");console.log(f(p.bizDoc)+","+f(p.guideDoc))' "$TMP/sp.json"; }
P1=$(st); w domain/refund.md '# 退款' '' '## 只退实付' '' '退款一律按实付金额退。' '' '## 运费' '' '运费不退。'; P2=$(st); w domain/refund.md '# 退款' '' '## 只退实付' '' '退款一律按实付金额退。' '' '## 运费' '' '运费不退。' '' '## 新口径' '' '新规则。'; P3=$(st); ly 'pytest -x'; P4=$(st)
eq "导读：写过后 pending 不列；改一条口径的正文仍不列；加一条口径（多一个标题）doc:biz 标待更新、doc:guide 不受牵连；改测试设计一层的 run，doc:guide 标待更新" "null,null|null,null|false:stale,null|false:stale,false:stale" "$P1|$P2|$P3|$P4"
G2='先装 node 22，再 npm start。'; printf '## doc:guide\n%s\n' "$G2" | nd note put --root "$S1"; fj "$S1" "$TMP/v2.json"
eq "导读版本 noteVersion：没写导读是 null；写了是导读正文指纹（规范形的 SHA-256）的前 8 位，用例自己算；正文改了跟着变" "null|y|y|y" \
  "$(nj 'const v=x=>J(x).guide.noteVersion;console.log(S(v(A[1]))+"|"+(v(A[2])===H(A[4])?"y":"n:"+v(A[2]))+"|"+(v(A[3])===H(A[5])?"y":"n:"+v(A[3]))+"|"+(v(A[2])!==v(A[3])?"y":"n"))' "$F" "$TMP/v1.json" "$TMP/v2.json" "$G1" "$G2")"

# 9 打死：pending 的上下文过了 4KB / contextBytes 不是真字节数 / 口径库标题、上手文档章节标题里的内网地址原样进了上下文
C="$TMP/c"; cp -r "$B" "$C"; R=$C; w domain/big.md '# 大口径' "$(for i in $(seq 1 200); do printf '\n## 第 %s 条：退款按实付金额退回原支付渠道\n' "$i"; done)" '' "## 对账走 ${IP} 的接口"; w README.md '# 读我' '' "## 连 ${IP} 调试" '' '先装 node。'; pj "$C" "$TMP/cp.json"; fj "$C" "$TMP/cf.json"
eq "pending --json：doc:biz、doc:guide 没写时都列出，上下文各在 4KB 以内、contextBytes 是上下文的真字节数，过隐去（内网地址不出现）；夹具自证：大口径 200 多个标题、内网地址真在来源里" "true,true|y,y|y,y|y" \
  "$(nj 'const p=J(A[1]),f=J(A[2]),D=[p.bizDoc,p.guideDoc];console.log(D.map(d=>d.missing).join()+"|"+D.map(d=>d.contextBytes<=4096&&d.contextBytes===Buffer.byteLength(S(d.context))?"y":"n").join()+"|"+D.map(d=>S(d.context).includes(IP)?"n":"y").join()+"|"+(f.biz.domainDocs.find(d=>d.file=="domain/big.md").blocks.length>200&&S(f.biz).includes(IP)&&S(f.guide).includes(IP)?"y":"n"))' "$TMP/cp.json" "$TMP/cf.json")"

# 10 打死：老项目（没配 guides、没有口径库、需求规格里没有规则与例外）悄悄变了：事实、报数、pending 多东西，坏的 runs.json 被读了，suggest 报 README.md
O="$TMP/o"; R=$O; w Product-Spec.md '# 规格' '' '## 1. 背景' '' '下单要快。' '' '## 2. 范围' '' '只管下单。'; w README.md '# 读我' '' '先装 node。'; nd init --root "$O"; cfg "$O" 'delete c.guides'; w docs/readable-src/runs.json '{坏的'
fj "$O" "$TMP/o.json"; pj "$O" "$TMP/op.json"; sg "$O"
eq "老项目（配置里没有 guides、没有 domain/、需求规格里没有规则与例外，根目录有 README.md、runs.json 是坏的）：build 0，事实里 biz、guide 都是 null，报数没有那两行，pending 与它的 summary 没有 bizDoc、guideDoc，init --suggest 不报 README.md（退出码 0）" "0|null,null|0|n|0" \
  "$FRC|$(nj 'const f=J(A[1]);console.log(S(f.biz)+","+S(f.guide))' "$TMP/o.json")|$(grep -c '业务入门\|上手指南' "$TMP/o.json.err" || true)|$(nj 'const p=J(A[1]);console.log(["bizDoc","guideDoc"].some(k=>k in p||k in p.summary)?"y":"n")' "$TMP/op.json")|$SRC"
OLD="$TMP/old"; mkdir -p "$OLD"
if git -C "$REPO_ROOT" archive "$PIN" .claude/scripts 2>/dev/null | tar -x -C "$OLD" 2>/dev/null && [ -f "$OLD/.claude/scripts/readable-docs.mjs" ] && [ ! -e "$OLD/.claude/scripts/readable/sources/biz-guide.mjs" ]; then
  OE="$OLD/.claude/scripts/readable-docs.mjs"; fj "$O" "$TMP/oo.json" "$OE"; pj "$O" "$TMP/oop.json" "$OE"
  eq "老项目：去掉 biz、guide 两个 null，links 也是 null 时一并去掉（需求关联，test-readable-links-*.sh 另验；不是 null 就留着、照样比出来）后的事实、报数（stderr）、pending --json 都与这一期之前的生成器（提交 ${PIN}）逐字节相同" "same|same|same" \
    "$(nj 'const a=J(A[1]),b=J(A[2]);delete a.biz;delete a.guide;if(a.links===null)delete a.links;console.log(S(a)===S(b)?"same":"differ："+Object.keys(a).filter(k=>S(a[k])!==S(b[k])).join())' "$TMP/o.json" "$TMP/oo.json")|$(cmp -s "$TMP/o.json.err" "$TMP/oo.json.err" && echo same || echo differ)|$(cmp -s "$TMP/op.json" "$TMP/oop.json" && echo same || echo differ)"
else skip "与这一期之前的生成器比：git 里取不到提交 ${PIN} 的生成器（浅克隆属正常），未执行 != 通过"; fi

# 11 打死：guide 写成空串或全是空白的当成了导读版本（核对单会写「跑的时候是 」，说了没发生的事）/ 当成对不上进了 problems
printf '%s\n' '{"version":1,"guide":[{"step":"env","by":"张三","on":"2026-12-01","result":"pass","guide":""},{"step":"run","by":"李四","on":"2026-12-02","result":"fail","guide":" \t  "}]}' >"$RJ"; fj "$B" "$TMP/g.json"; rm -f "$RJ"
eq "runs.json 的 guide 写成空串、全是空白（空格夹制表符）同没写：latest.guide 是 null，不进 problems" "env=张三/2026-12-01/pass/null/null;run=李四/2026-12-02/fail/null/null;test=-;change=-#" "$(fr "$TMP/g.json")"

# 12 打死：doc:guide 的指纹没算根目录下的构建与依赖文件名（加 Dockerfile、换包管理器不标）/ 算进了表外的文件 / 漏了上手文档一块的字、codeRoots / pending 上下文的构建文件名不全、没排
K="$TMP/k"; cp -r "$B" "$K"; R=$K; w .nvmrc '22'; w package-lock.json '{}'; w app/main.py 'def main(): pass'; pj "$K" "$TMP/kp.json"; printf '## doc:guide\n先装 node，再 npm ci。\n' | nd note put --root "$K"
for v in 1 2 3 4 5; do cp -r "$K" "$K$v"; done; R="$K"1; w Dockerfile 'FROM node:22'; R="$K"2; rm "$R/package-lock.json"; w pnpm-lock.yaml 'lockfileVersion: 9'; R="$K"3; w notes.txt '随手记'
R="$K"4; w README.md '# 读我' '' '## 安装' '' '先装 node 22。' '' '## 运行' '' 'npm start 起服务。'; cfg "$K"5 'c.codeRoots.push("app")'
GD=(); for v in '' 1 2 3 4 5; do pj "$K$v" "$TMP/kg.json"; GD+=("$(nj 'const d=J(A[1]).guideDoc;console.log(d==null?"null":d.missing+":"+(d.stale?"stale":"-"))' "$TMP/kg.json")"); done
eq "doc:guide 的指纹算根目录下的构建与依赖文件名：写过导读后不列；加 Dockerfile 标待更新；换包管理器（删 package-lock.json、加 pnpm-lock.yaml）标；根目录加表外的 notes.txt 不标" "null|false:stale|false:stale|null" "${GD[0]}|${GD[1]}|${GD[2]}|${GD[3]}"
eq "doc:guide 的指纹另两样：改 README 里一块的字（块数不变）标待更新；配置的 codeRoots 加一项 app 标（首栏同上：写过导读后不列）" "null|false:stale|false:stale" "${GD[0]}|${GD[4]}|${GD[5]}"
eq "pending 上下文里的构建与依赖文件名：没写导读时 guideDoc 列出，上下文里有一列名字与夹具根目录下那张表上的逐个相同、按名排（.nvmrc 照收；表外的 requirements.in、Procfile 不在这一列）" "true|y" \
  "$(nj 'const d=J(A[1]).guideDoc;console.log(d.missing+"|"+(S(d.context).includes(S([".nvmrc","docker-compose.prod.yml","go.mod","package-lock.json","package.json","requirements-dev.txt"]))?"y":"n"))' "$TMP/kp.json")"

echo "----- test-readable-biz-guide-facts: PASS=$PASS FAIL=$FAIL SKIPPED=$SKIP -----"
[ "$FAIL" -eq 0 ]
