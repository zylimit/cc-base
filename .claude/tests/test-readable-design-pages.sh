#!/usr/bin/env bash
# risk: high
# test-readable-design-pages.sh — 人读文档 · 算法设计的页面与核对黑盒回归（phase5-design-contract.md C、D、E 节与 G 节「页面与核对」；取事实归 test-readable-design-facts.sh）。
# 断言只从契约推：页面按 D 节的读回标记（data-section / data-row / data-k / data-anchor）读回，期望的数取 build --facts-json，另留几个写死的字面量当对照。夹具全是合成项目、合成规则。
set -eu
REPO_ROOT=$(cd "$(dirname "$0")/../.." && pwd)
ENGINE="${1:-$REPO_ROOT/.claude/scripts/readable-docs.mjs}"
PIN=a487b03   # 这一期之前的最后一个提交：「没有算法设计时逐字节不变」的旧版从它取，不取 HEAD
echo "===== test-readable-design-pages ====="
if ! command -v node >/dev/null 2>&1; then echo "SKIPPED: 无 node，未执行 != 通过。"; exit 0; fi
[ -f "$ENGINE" ] || { echo "  [FAIL] 缺被测脚本：$ENGINE" >&2; exit 1; }
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
PASS=0; FAIL=0; SKIP=0
eq() { if [ "$2" = "$3" ]; then PASS=$((PASS + 1)); printf '  [PASS] %s\n' "$1"; else FAIL=$((FAIL + 1)); printf '  [FAIL] %s\n' "$1"; fi; printf '         EXPECT %s\n         GOT    %s\n' "$2" "$3"; }
nd() { env -u CLAUDE_PROJECT_DIR node "$ENGINE" "$@"; }
bd() { RB=0; nd build --root "$1" >/dev/null 2>&1 || RB=$?; }
ck() { RC=0; nd check --json --root "$1" >"$TMP/c.json" 2>/dev/null || RC=$?; }
last() { nd check --root "$1" 2>&1 | tail -1; }
yn() { if "$@" >/dev/null 2>&1; then printf y; else printf n; fi; }
hs() { (cd "$1/docs/readable" 2>/dev/null && { find . -type f | sort; find . -type f | sort | xargs cat; } | cksum) || echo none; }
sm() { [ "$1" = "$2" ] && echo same || echo differ; }
# pk <词;词…>：check 退出码非 0？｜有没有一条 kind 以 design- 开头、where+detail（空白不计）含全部这些词的问题
pk() { node -e 'const q=s=>s.replace(/\s+/g,"");try{const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")),w=process.argv[3].split(";").filter(Boolean).map(q);console.log((process.argv[2]!=="0"?"y":"n")+"|"+(j.problems.some(p=>p.kind.startsWith("design-")&&w.every(x=>q(p.where+" "+p.detail).includes(x)))?"y":"n"))}catch(e){console.log("NOJSON")}' "$TMP/c.json" "$RC" "$1"; }
cat >"$TMP/h.js" <<'EOF'
const fs=require('fs'),J=f=>JSON.parse(fs.readFileSync(f,'utf8')),rd=f=>fs.readFileSync(f,'utf8'),p2=i=>String(i+1).padStart(2,'0'),sq=s=>String(s).replace(/\s+/g,'');
const dec=s=>s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#0?39;/g,"'").replace(/&amp;/g,'&');
const txt=h=>dec(h.replace(/<(script|style)[\s\S]*?<\/\1>/g,' ').replace(/<\/?(br|td|th|tr|li|p|div|section|ul|ol|table|thead|tbody|h[1-6]|main|header|footer)\b[^>]*>/g,' ').replace(/<[^>]+>/g,'')).replace(/\s+/g,' ').trim();
const spans=(h,at)=>{const o=[],re=new RegExp('<(\\w+)[^>]*\\s'+at+'=[^>]*>','g');let m;while((m=re.exec(h))){const re2=new RegExp('<(/?)'+m[1]+'(?=[\\s>/])[^>]*>','g');re2.lastIndex=m.index+m[0].length;let d=1,x;while(d&&(x=re2.exec(h)))d+=x[1]?-1:1;o.push([m.index,d?h.length:re2.lastIndex,m[0]])}return o};
const val=(t,at)=>(t.match(new RegExp(at+'="([^"]*)"'))||[])[1];
const rows=h=>{const S=spans(h,'data-section');return spans(h,'data-row').map(([a,b,t])=>{const s=S.filter(([c,d])=>c<=a&&d>=b).sort((p,q)=>(p[1]-p[0])-(q[1]-q[0]))[0];return{k:dec(val(t,'data-row')||''),sec:s?val(s[2],'data-section'):null,html:h.slice(a,b),text:txt(h.slice(a,b))}})};
const cH=(r,k)=>spans(r.html,'data-k').filter(s=>val(s[2],'data-k')===k).map(s=>r.html.slice(s[0],s[1]))[0],c=(r,k)=>{const x=cH(r,k);return x===undefined?x:txt(x)};
// 每一份后面那句「这个模块 M 个文件里 N 个在它的代码范围内」按先后读回成 "M/N+M/N"；fmn 是事实里的同一串（M 是模块的文件数，N 是 designDocs[].files）
const mn=t=>[...sq(t).matchAll(/这个模块(\d+)个文件里(\d+)个在它的代码范围内/g)].map(x=>x[1]+'/'+x[2]).join('+'),fmn=m=>m.designDocs.map(p=>(Array.isArray(m.files)?m.files.length:m.files)+'/'+p.files).join('+');
const same=(a,b)=>JSON.stringify([...a].sort())==JSON.stringify([...b].sort());
const sec=(h,s)=>{const x=spans(h,'data-section').find(t=>val(t[2],'data-section')===s);return x?h.slice(x[0],x[1]):null};
// 手改用：只在 data-row 为 k 的那一行里动；找不到行就原样返回（后面的 check 会是 0 条，断言自己变红）
const inRow=(h,k,fn)=>{const s=spans(h,'data-row').find(t=>dec(val(t[2],'data-row')||'')===k);return s?h.slice(0,s[0])+fn(h.slice(s[0],s[1]))+h.slice(s[1]):h};
const num=(x,k,v)=>x.replace(new RegExp('(data-k="'+k+'"[^>]*>)[^<]*'),'$1'+v);
const LEAD='规则未成文的模块，它的判据只在代码里；要补，走设计详述的流程，不在这里写';
const pre=R=>R+'/docs/readable/';
// 算法设计首页：报数、一览、模块一览、两段缺口，逐格对事实
const ix=(R,F)=>{const f=J(F),D=f.designDocs,M=(f.arch&&f.arch.modules)||[],h=rd(pre(R)+'design/index.html'),rs=rows(h),b=[],S=s=>rs.filter(r=>r.sec==s),N=d=>d.rules.filter(x=>!x.tests.length).length,sum=g=>String(D.reduce((a,d)=>a+g(d),0)),t={html:sec(h,'tally')||''};
[['docs',String(D.length)],['rules',sum(d=>d.rules.length)],['untested',sum(N)],['superseded',sum(d=>d.superseded.length)]].forEach(([k,v])=>{if(c(t,k)!==v)b.push('tally.'+k+'='+c(t,k))});
if(!same(S('docs').map(r=>r.k),D.map(d=>d.file)))b.push('docs.keys');else S('docs').forEach(r=>{const i=D.findIndex(d=>d.file==r.k),d=D[i];if(c(r,'key')!==d.file||c(r,'rules')!==String(d.rules.length)||c(r,'untested')!==String(N(d))||c(r,'superseded')!==String(d.superseded.length)||!d.scope.every(x=>(c(r,'scope')||'').includes(x))||!r.html.includes('doc-'+p2(i)+'/index.html')||!r.text.includes(d.name))b.push('docs.cell:'+r.k)});
if(!M.length){if(sec(h,'modules')!==null)b.push('没有架构而出了模块一览')}else{if(!sq(txt(sec(h,'modules')||'')).includes(sq(LEAD)))b.push('modules.lead');
if(!same(S('modules').map(r=>r.k),M.map(m=>m.id)))b.push('modules.keys');else S('modules').forEach(r=>{const m=M.find(x=>x.id==r.k),L=m.designDocs.map(p=>'doc-'+p2(D.findIndex(d=>d.file==p.file))+'/index.html');if(mn(r.text)!==fmn(m))b.push('modules.MN:'+r.k+'='+mn(r.text));if(c(r,'has')!==(L.length?'有':'规则未成文')||c(r,'module')!==m.id||!r.html.includes('arch/m-'+m.id+'.html')||!L.every(x=>r.html.includes(x))||(r.html.match(/doc-\d\d\/index\.html/g)||[]).length!==L.length)b.push('modules.cell:'+r.k)})}
const G=D.flatMap(d=>d.gaps.map((g,i)=>[d.file+' '+(i+1),g]));if(!same(S('gaps').map(r=>r.k),G.map(x=>x[0])))b.push('gaps.keys');else G.forEach(([k,g])=>{if(!sq(S('gaps').find(r=>r.k==k).text).includes(sq(g)))b.push('gaps.text:'+k)});
if(!same(S('orphanTags').map(r=>r.k),f.designOrphanTags.map(x=>x.id+' '+x.file+':'+x.line)))b.push('orphan.keys');
return b.join(';')+'|'+['docs','rules','untested','superseded'].map(k=>c(t,k)).join()+'|'+S('modules').map(r=>r.k+'='+c(r,'has')).join()+'|'+S('gaps').length+'|'+S('orphanTags').length};
// 规则表：行不多不少，编号 / 标题 / 代码 / 常量 / 测试逐格对事实；「没有测试」「没写」不带 data-k；编号链到章页上真有的那一块
const rl=(R,F)=>{const D=J(F).designDocs,b=[],o=[];D.forEach((d,i)=>{const dir=pre(R)+'design/doc-'+p2(i)+'/',h=rd(dir+'rules.html'),rs=rows(h),A=rs.filter(r=>r.sec=='rules'),U=rs.filter(r=>r.sec=='superseded'),n=x=>b.push(d.file+':'+x);
if(!same(A.map(r=>r.k),d.rules.map(x=>x.id)))return n('keys='+A.map(r=>r.k));
A.forEach(r=>{const q=d.rules.find(x=>x.id==r.k),tag=r.html.slice(0,r.html.indexOf('>')+1),lk=r.html.match(/href="(s-\d\d\.html)#([^"]+)"/);
if(c(r,'id')!==q.id||c(r,'title')!==q.title||val(tag,'data-anchor')!=='rule:'+q.id||!/\sid="[^"]+"/.test(tag))n('id/title/anchor:'+q.id);
if(!lk||!fs.existsSync(dir+lk[1])||!rd(dir+lk[1]).includes('id="'+lk[2]+'"'))n('link:'+q.id);
for(const k of ['code','constants'])if(q[k]?(sq(c(r,k))!==sq(q[k].replace(/`/g,''))||!/<code[\s>]/.test(cH(r,k))):(c(r,k)!==undefined||!r.text.includes('没写')))n(k+':'+q.id);
if(q.tests.length?(c(r,'tests')!==String(q.tests.length)||!q.tests.every(x=>sq(r.text).includes(sq(x.file+' 第 '+x.line+' 行')))):(c(r,'tests')!==undefined||!r.text.includes('没有测试')))n('tests:'+q.id);
o.push(q.id+'='+(c(r,'tests')||(r.text.includes('没有测试')?'没有测试':'?')))});
if(!same(U.map(r=>r.k),d.superseded.map(x=>x.id))||!U.every(r=>c(r,'title')===d.superseded.find(x=>x.id==r.k).title))n('superseded');
if(!d.superseded.length&&sec(h,'superseded')!==null)n('没有已取代而出了这一段');if(!rd(dir+'index.html').includes('rules.html'))n('清单页没链到规则表')});return b.join(';')+'|'+o.join(';')};
// 架构模块页的「设计详述：」那一行
const mp=(R,F)=>{const f=J(F),D=f.designDocs,b=[],o=[];for(const m of f.arch.modules){const h=rd(pre(R)+'arch/m-'+m.id+'.html'),s=sec(h,'designDocs'),rs=rows(h).filter(r=>r.sec=='designDocs');
if(s===null||!txt(s).includes('设计详述：')){b.push(m.id+':没有这一行');continue}
if(!same(rs.map(r=>r.k),m.designDocs.map(x=>x.file))||mn(txt(s))!==fmn(m)||!rs.every(r=>r.html.includes('design/doc-'+p2(D.findIndex(d=>d.file==r.k))+'/index.html')))b.push(m.id+':rows');
const none=c({html:s},'none');if(m.designDocs.length?none!==undefined:none!=='规则未成文')b.push(m.id+':none');o.push(m.id+'='+(none?'none':mn(txt(s))))}return b.join(';')+'|'+o.join()};
// 清单页与章页：横条两句、链到规则表、块的锚点前面接 designdoc:<两位序号>/
const ch=(R,F)=>{const b=[];let n=0;J(F).designDocs.forEach((d,i)=>{const dir=pre(R)+'design/doc-'+p2(i)+'/';for(const p of fs.readdirSync(dir).filter(x=>/^(index|s-\d\d)\.html$/.test(x))){const h=rd(dir+p),T=sq(txt(h));n++;
if(!T.includes(sq('这是 '+d.file+' 的原文，是这个模块现行的规则；规则与代码对不上时以它为准去改代码，或先改它'))||!T.includes(sq('现行规则 '+d.rules.length+' 条'))||!h.includes('rules.html'))b.push(d.file+'/'+p+':横条');
const A=[...h.matchAll(/data-anchor="([^"]*)"/g)].map(m=>dec(m[1]));if(p!='index.html'&&(!A.length||!A.every(a=>a.startsWith('designdoc:'+p2(i)+'/'))))b.push(d.file+'/'+p+':锚点')}});return b.join(';')+'|'+(n>4?'y':'n')};
module.exports={fs,J,rd,sq,txt,rows,c,cH,sec,inRow,num,ix,rl,mp,ch,spans,val};
EOF
nj() { node -e "const H=require('$TMP/h.js'),fs=H.fs;try{$1}catch(e){console.log('THROW '+String(e.message).slice(0,120))}" "${@:2}"; }
w() { mkdir -p "$(dirname "$R/$1")"; local f=$1; shift; printf '%s\n' "$@" >"$R/$f"; }
mm() { printf '{"id":"%s","title":"%s","layer":"业务","paths":["app/%s/**"],"status":"proposed"}' "$1" "$2" "$1"; }
DA=docs/design/a-计价-设计.md; DB=docs/design/b-配送-设计.md
# 合成项目：计价（两条现行、一条已取代，02 没有测试也没写代码与常量）、配送（没有一级标题、两处结构缺口、没有取代记录）；模块 mix 落进两份、misc 不落
mkfx() { R=$1; mkdir -p "$R/docs/readable-src" "$R/sql"; printf '# 合成需求\n\n## 1. 概述\n\n一句话。\n' >"$R/Product-Spec.md"; echo 'CREATE TABLE orders (id int PRIMARY KEY);' >"$R/sql/s.sql"
  printf '{"version":1,"title":"t","spec":"Product-Spec.md","ddl":["sql/s.sql"],"codeRoots":["app"],"ignore":[]}\n' >"$R/docs/readable-src/config.json"
  printf '{"version":1,"tableGroups":[],"dynamicTables":[],"layers":["业务"],"modules":[%s,%s,%s,%s]}\n' "$(mm price 计价)" "$(mm ship 配送)" "$(mm mix 混合)" "$(mm misc 杂项)" >"$R/docs/readable-src/map.json"
  w "$DA" '# 计价设计详述' '' '> 代码范围：`app/price/**`, `app/mix/**`' '' '## 1. 概述' '' '- 先减免再归零的顺序不能换' '- 金额一律按分计' '' '## 2. 规则（按执行顺序）' '' '#### **PR-CAL-01**：满额减免' '' '- **规则**：金额不小于 MAX_N 时减去 CUT_N' '- **代码**：`app/price/calc.py:cut`' '- **常量**：`MAX_N`' '' \
    '#### PR-CAL-02 负数归零' '' '- **规则**：金额小于零时取零' '' '## 5. 取代记录' '' '#### PR-CAL-00 旧折扣 → 被 2026-01-01 PR-CAL-01 取代'
  w "$DB" '> 代码范围：`app/ship/**`, `app/mix/one.py`, `app/nowhere/**`' '' '## 2. 规则（按执行顺序）' '' '#### 没有编号的标题' '' '#### SH-RT-01 超重加收' '' '- **规则**：超过上限按档加收'
  w tests/test_price.py '# rule: PR-CAL-01' 'def test_a(): pass' '# rule: ZZ-NO-99' '# rule: PR-CAL-01' '# rule: PR-CAL-00'; w tests/ship.test.js '// rule: SH-RT-01'
  w app/price/calc.py 'MAX_N = 160' 'def cut(v): return v'; w app/ship/route.py 'def fee(): pass'; w app/mix/one.py 'A = 1'; w app/mix/two.py 'B = 2'; w app/misc/x.py 'C = 3'; }
B="$TMP/b"; mkfx "$B"; bd "$B"; FJ="$TMP/f.json"; nd build --facts-json --root "$B" >"$FJ" 2>/dev/null || true; ck "$B"; D="$B/docs/readable"; HB=$(hs "$B")
NUM=$(nj 'const d=H.J(process.argv[1]).designDocs;console.log("算法设计 "+d.length+" 份、规则 "+d.reduce((a,x)=>a+x.rules.length,0)+" 条，页面上读回 "+d.reduce((a,x)=>a+x.rules.length,0)+" 条")' "$FJ")

# 1 打死：漏出页面 / 干净夹具上核对误报 / 摘要不报算法设计 / 总首页没有入口或排错位置
eq "页面齐全：算法设计首页、两份各有清单页与规则表；build 0、未动过 check 退出码 0、末行「不一致 0 条」、摘要有「${NUM}」；总首页入口排在架构设计之后、需求规格之前" "0|yyyyy|0|不一致 0 条|y|y" \
  "$RB|$(yn test -f "$D/design/index.html")$(yn test -f "$D/design/doc-01/index.html")$(yn test -f "$D/design/doc-01/rules.html")$(yn test -f "$D/design/doc-02/index.html")$(yn test -f "$D/design/doc-02/rules.html")|$RC|$(last "$B")|$(yn eval 'nd check --root "$B" 2>&1 | grep -qF "$NUM"')|$(nj 'const h=H.rd(process.argv[1]),a=h.indexOf("arch/index.html"),d=h.indexOf("design/index.html"),s=h.indexOf("spec/index.html");console.log(a>=0&&a<d&&d<s&&H.txt(h).includes("算法设计")?"y":"n")' "$D/index.html")"

# 2 打死：首页报数 / 一览的数与事实不符、模块的「有 / 规则未成文」写错或链错、缺口与对不上的标签漏行。后四栏是照夹具写死的对照，不取事实
eq "算法设计首页：tally 四个数、一览每份一行（来源路径、代码范围原样、三个数、链到清单页）、模块一览每模块一行（has、链到模块页与对应那几份、每份的 M 个文件里 N 个）与段首那句、结构缺口与对不上的标签的 data-row 键集，逐项与事实相同" \
  "|2,3,1,1|price=有,ship=有,mix=有,misc=规则未成文|2|2" "$(nj 'console.log(H.ix(process.argv[1],process.argv[2]))' "$B" "$FJ")"

# 3 打死：规则表少一条 / 「没有测试」写成有 / 测试个数或「文件 第几行」不对 / 代码常量走样或反引号照出来了 / 已取代混进现行 / 编号链到不存在的块
eq "规则表：每份现行规则每条一行（data-row 编号、data-anchor=rule:<编号>、行有 id）、标题、代码与常量（等宽、去掉反引号后与事实的原文相同；没写的写「没写」不带 data-k）、测试个数与每个「文件 第几行」（没有的写「没有测试」不带 data-k）、编号链到章页上真有的块；已取代段行与事实相同、没有就不出；清单页链到规则表" \
  "|PR-CAL-01=2;PR-CAL-02=没有测试;SH-RT-01=1" "$(nj 'console.log(H.rl(process.argv[1],process.argv[2]))' "$B" "$FJ")"

# 4 打死：模块页漏了「设计详述：」那一行 / 没有设计详述的模块被写成有 / 链错份 / 只有一个文件落进范围却写成全在（后一栏的 M/N 是照夹具写死的：mix 两个文件，a 里 2 个、b 里 1 个）
eq "架构模块页：每页一行 data-section=designDocs，一份一个 data-row 并链到那一份的清单页，每份后面「这个模块 M 个文件里 N 个在它的代码范围内」与事实相同；没有的是 data-k=none「规则未成文」" "|price=1/1,ship=1/1,mix=2/2+2/1,misc=none" "$(nj 'console.log(H.mp(process.argv[1],process.argv[2]))' "$B" "$FJ")"

# 5 打死：章页没有「这是原文」横条或第二句 / 块的锚点没接 designdoc:<序号>/（会与需求规格的锚点撞）
eq "清单页与各章页：横条两句（这是 <路径> 的原文…；现行规则几条）、链到规则表；章页块的锚点都以 designdoc:<两位序号>/ 开头" "|y" "$(nj 'console.log(H.ch(process.argv[1],process.argv[2]))' "$B" "$FJ")"

# 6–22 打死：页面与来源对不上而 check 报 0 条。每处只手改一个页面的一处，核对完把页面放回去
tm() { local f="$D/$2"; [ -f "$f" ] || { eq "手改 $1（页面不在，没法改）" "页面在" "不在：$2"; return 0; }; cp "$f" "$TMP/bak"; node -e 'const H=require(process.argv[1]),f=process.argv[2],h=H.rd(f);H.fs.writeFileSync(f,(new Function("h","H","return "+process.argv[3]))(h,H))' "$TMP/h.js" "$f" "$3"; ck "$B"; cp "$TMP/bak" "$f"
  eq "手改 $1 → check 退出码非 0，有一条 design- 开头的问题点到「$4」" "y|y" "$(pk "$4")"; }
CHP=$(cd "$D" 2>/dev/null && grep -lF 顺序不能换 design/doc-01/s-*.html | head -1 || true); LN=$(grep -n 顺序不能换 "$B/$DA" | cut -d: -f1)
tm "章页一个字（零丢失）" "$CHP" 'h.replace("顺序不能换","顺序不能挽")' "${DA};第 ${LN} 行"
tm "规则表删掉 PR-CAL-02 那一行" design/doc-01/rules.html 'H.inRow(h,"PR-CAL-02",x=>"")' "PR-CAL-02"
tm "规则表把 PR-CAL-02 的「没有测试」写成有 1 个" design/doc-01/rules.html 'H.inRow(h,"PR-CAL-02",x=>x.replace("没有测试","<span data-k=\"tests\">1</span> 个"))' "PR-CAL-02"
tm "规则表 PR-CAL-01 的测试个数 2 写成 5" design/doc-01/rules.html 'H.inRow(h,"PR-CAL-01",x=>H.num(x,"tests","5"))' "PR-CAL-01"
tm "规则表 PR-CAL-01 的标题改一个字" design/doc-01/rules.html 'H.inRow(h,"PR-CAL-01",x=>x.replace("满额减免","满额减兔"))' "PR-CAL-01"
tm "首页报数里没有测试的条数" design/index.html 'H.num(h,"untested","9")' ""
tm "首页一览里计价那一份的现行规则数" design/index.html "H.inRow(h,\"$DA\",x=>H.num(x,\"rules\",\"9\"))" "$DA"
tm "模块一览 misc 的「规则未成文」写成「有」" design/index.html 'H.inRow(h,"misc",x=>H.num(x,"has","有"))' "misc"
tm "模块一览 price 的「有」写成「规则未成文」" design/index.html 'H.inRow(h,"price",x=>H.num(x,"has","规则未成文"))' "price"
tm "结构缺口段删一行" design/index.html "H.inRow(h,\"$DB 1\",x=>\"\")" "$DB"
tm "对不上的测试标签段删一行" design/index.html 'H.inRow(h,"ZZ-NO-99 tests/test_price.py:3",x=>"")' "ZZ-NO-99"
tm "架构模块页 price 的「设计详述：」那一行里删掉那一份" arch/m-price.html "H.inRow(h,\"$DA\",x=>\"\")" "price"
# E 节这一轮新加的逐项比：个数没变而内容错了的那几种（「哪条测试守着哪条规则」写错、链错块、链错份、文件个数写大）
tm "规则表 PR-CAL-01 一个测试的行号（第 4 行写成第 7 行，个数不变）" design/doc-01/rules.html 'H.inRow(h,"PR-CAL-01",x=>x.replace("第 4 行","第 7 行"))' "PR-CAL-01"
tm "规则表 PR-CAL-01 编号的链接换成 PR-CAL-02 那一块的地址（块真有，只是不是它的落点）" design/doc-01/rules.html '(m=>H.inRow(h,"PR-CAL-01",x=>x.replace(/href="s-[^"]*"/,m)))(H.rows(h).find(r=>r.k=="PR-CAL-02").html.match(/href="s-[^"]*"/)[0])' "PR-CAL-01"
tm "规则表已取代的 PR-CAL-00 的行号" design/doc-01/rules.html 'H.inRow(h,"PR-CAL-00",x=>H.num(x,"line","第 99 行"))' "PR-CAL-00"
tm "架构模块页 price 那一份的链接指到另一份" arch/m-price.html "H.inRow(h,\"$DA\",x=>x.replace(\"doc-01/\",\"doc-02/\"))" "price"
tm "模块一览 mix 在配送那一份的文件个数（2 个里 1 个写成 2 个）" design/index.html 'H.inRow(h,"mix",x=>x.replace("2 个文件里 1 个","2 个文件里 2 个"))' "mix"

# 18 打死：落盘前的自检该拦没拦（三个注入点）/ 拦了却已经动了原有页面
inj() { IRC=0; READABLE_FAIL_AT=$1 nd build --root "$B" >/dev/null 2>&1 || IRC=$?; printf '%s|%s' "$IRC" "$(sm "$HB" "$(hs "$B")")"; }
I1=$(inj design-doc-render); I2=$(inj design-rule-drop); I3=$(inj design-module-flip); ck "$B"
eq "三个注入点 design-doc-render / design-rule-drop / design-module-flip：build 各自退出码 3、原有页面哈希不变；之后 check 仍是 0" "3|same;3|same;3|same;0" "$I1;$I2;$I3;$RC"

# 19 打死：两次生成不是逐字节相同（另起一个目录从头生成，与 B 比）
T2="$TMP/t2"; mkfx "$T2"; bd "$T2"; eq "两次生成逐字节相同：同一个合成项目另起目录生成，整个 docs/readable 哈希相同；原地再 build 一次也相同" "same|same" "$(sm "$HB" "$(hs "$T2")")|$(bd "$B"; sm "$HB" "$(hs "$B")")"

# 20 打死：没有架构这一份时首页硬出模块一览 / 别的段跟着没了 / build 或 check 失败
NA="$TMP/na"; mkfx "$NA"; nj 'const f=process.argv[1],j=H.J(f);j.codeRoots=[];fs.writeFileSync(f,JSON.stringify(j))' "$NA/docs/readable-src/config.json"; bd "$NA"; nd build --facts-json --root "$NA" >"$TMP/fna.json" 2>/dev/null || true; ck "$NA"
eq "没有架构这一份（codeRoots 为空）：build 0、check 0；首页没有模块一览，报数、一览、两段缺口照出且与事实相同；规则表照出" "0|0|n|" \
  "$RB|$RC|$(yn test -d "$NA/docs/readable/arch")|$(nj 'const a=process.argv.slice(1),x=H.ix(...a),y=H.rl(...a);console.log(x.split("|")[0]+y.split("|")[0]+(x.split("|")[2]?"有模块行":"")+(H.sec(H.rd(a[0]+"/docs/readable/design/index.html"),"docs")===null?"一览没了":""))' "$NA" "$TMP/fna.json")"

# 21–22 打死：没有设计详述的项目多出东西（页面、入口、模块页那一行、摘要）/ 注入点悄悄成功
ND="$TMP/nd"; mkfx "$ND"; rm -rf "$ND/docs/design"; bd "$ND"; ck "$ND"; HN=$(hs "$ND"); NRC=0; READABLE_FAIL_AT=design-rule-drop nd build --root "$ND" >/dev/null 2>&1 || NRC=$?
eq "没有 docs/design/：build 0、check 0；不出 design/ 目录、总首页没有「算法设计」、模块页没有 designDocs 那一行、check 的输出里没有「算法设计」；设注入点直接报错退出码 3、页面不动" "0|0|nnnn|3|same" \
  "$RB|$RC|$(yn test -e "$ND/docs/readable/design")$(yn grep -rqF 算法设计 "$ND/docs/readable")$(yn grep -rqF designDocs "$ND/docs/readable")$(yn eval 'nd check --root "$ND" 2>&1 | grep -qF 算法设计')|$NRC|$(sm "$HN" "$(hs "$ND")")"
OLD="$TMP/old"; mkdir -p "$OLD"
if (cd "$REPO_ROOT" && git archive "$PIN" .claude/scripts 2>/dev/null) | tar -x -C "$OLD" 2>/dev/null && [ -f "$OLD/.claude/scripts/readable-docs.mjs" ]; then
  O="$TMP/o"; mkfx "$O"; rm -rf "${O:?}/docs/design"; OC="$TMP/oc"; cp -r "$O" "$OC"; rm -rf "${O:?}/tests" "${OC:?}/tests"; bd "$OC"; ORC=0; env -u CLAUDE_PROJECT_DIR node "$OLD/.claude/scripts/readable-docs.mjs" build --root "$O" >/dev/null 2>&1 || ORC=$?
  eq "没有 docs/design/、也没有测试文件时（测试设计是下一期加的，有测试文件时的对照归 test-readable-test-pages.sh），现在的与这一期之前（提交 ${PIN} 的代码）各自生成的整套页面逐字节相同" "0|0|same" "$RB|$ORC|$(sm "$(hs "$OC")" "$(hs "$O")")"
else SKIP=$((SKIP + 1)); echo "  [SKIPPED] 取不到提交 ${PIN}（浅克隆或不在 git 里），「与这一期之前逐字节相同」没跑；未执行 != 通过"; fi

# 23 打死：自检在带隐去命中的设计详述上误拦，正常 build 落不了盘 / 地址漏到页面上
X="$TMP/x"; mkfx "$X"; printf '%s\n' '' '#### SH-RT-08 内网 10.1.2.3 直连加收' '' '- **规则**：走 10.1.2.3 的单子加收' '- **代码**：`app/ship/route.py:fee` 连 10.1.2.3' >>"$X/$DB"; bd "$X"; ck "$X"
eq "规则的标题、正文与「代码」字段里带私网样子的地址：build 0、所有页面里搜不到这个地址、check 0 条；规则表上这条规则还在" "0|n|0|不一致 0 条|1" \
  "$RB|$(yn grep -rqF 10.1.2.3 "$X/docs/readable")|$RC|$(last "$X")|$(nj 'console.log(H.rows(H.rd(process.argv[1])).filter(r=>r.sec=="rules"&&r.k=="SH-RT-08").length)' "$X/docs/readable/design/doc-02/rules.html" 2>/dev/null)"

# 23b 打死：页面说「哪里都没有这个编号」而被排除的那一份里明明有（A 节）/ 一份写法少见的设计详述让整套生成失败（D 节）
V="$TMP/v"; mkfx "$V"; R=$V; F3='```'; nj 'const f=process.argv[1],j=H.J(f);j.ignore=["docs/design/c-*"];fs.writeFileSync(f,JSON.stringify(j))' "$V/docs/readable-src/config.json"
w docs/design/c-忽略-设计.md '# 忽略设计' '' '> 代码范围：`app/misc/**`' '' '## 2. 规则' '' '#### IG-X-01 被排掉的规则'; echo '# rule: IG-X-01' >>"$V/tests/test_price.py"
printf '%s\n' '' '#### SH-RT-05 带示例的规则' '' '- **规则**：写法见下' '' '~~~' "$F3" '#### EX-AMP-01 示例里的标题' '~~~' >>"$V/$DB"; bd "$V"; ck "$V"; LX=$(grep -n 'EX-AMP-01' "$V/$DB" | cut -d: -f1); nd build --facts-json --root "$V" >"$TMP/fv.json" 2>/dev/null || true
VI="$V/docs/readable/design/index.html"; VR="$V/docs/readable/design/doc-02/rules.html"; GS="规则 EX-AMP-01（第 ${LX} 行）在章页上找不到对应的那一块"
eq "被 ignore 排掉的那一份里的规则、测试标了它：对不上的标签那一行写「在被 ignore 排除的那一份设计详述里」，不写「都没有这个编号」" "y|n" \
  "$(nj 'const r=H.rows(H.rd(process.argv[1])).find(r=>r.sec=="orphanTags"&&r.k.startsWith("IG-X-01 "));console.log(r?(H.sq(r.text).includes(H.sq("在被 ignore 排除的那一份设计详述里"))?"y":"n")+"|"+(r.text.includes("都没有这个编号")?"y":"n"):"没有 IG-X-01 这一行")' "$VI" 2>/dev/null)"
eq "规则在章页上找不到落点（~~~ 围栏里一行三个反引号再一个四级标题）：build 0、规则表上 EX-AMP-01 照出且编号不带链接、首页结构缺口里配送那一份 2 条变 3 条且有一条是「${GS}」、check 0 条" "0|1|n|3|y|0|不一致 0 条" \
  "$RB|$(nj 'const r=H.rows(H.rd(process.argv[1])).filter(r=>r.sec=="rules"&&r.k=="EX-AMP-01"),g=H.rows(H.rd(process.argv[2])).filter(r=>r.sec=="gaps"&&r.k.startsWith(process.argv[3]+" "));console.log(r.length+"|"+(r.some(x=>/<a\s/.test(H.cH(x,"id")||""))?"y":"n")+"|"+g.length+"|"+(g.some(x=>H.sq(x.text).includes(H.sq(process.argv[4])))?"y":"n"))' "$VR" "$VI" "$DB" "$GS" 2>/dev/null)|$RC|$(last "$V")"
eq "同一个夹具：build --facts-json 里配送那一份的 gaps 不含这一条、仍是 2 条（B 节：找不到落点是出页面时才知道的，不在事实里）" "2|n" "$(nj 'const g=H.J(process.argv[1]).designDocs.find(d=>d.file==process.argv[2]).gaps;console.log(g.length+"|"+(g.some(x=>x.includes("在章页上找不到对应的那一块"))?"y":"n"))' "$TMP/fv.json" "$DB")"
# 23c 打死：文件名里的地址从 data-row / 链接 / 页首漏出去，或自检因此误拦；隐去清单的处数按显示次数而不是按来源记
X3="$TMP/x3"; mkfx "$X3"; mv "$X3/$DB" "$X3/docs/design/b-10.1.2.3-网关.md"; bd "$X3"; ck "$X3"
eq "设计详述的文件名里带地址样子的字（b-10.1.2.3-网关.md）：build 0、所有页面（含属性）里搜不到这个地址、check 0 条；首页一览仍是两份" "0|n|0|不一致 0 条|2" \
  "$RB|$(yn grep -rqF 10.1.2.3 "$X3/docs/readable")|$RC|$(last "$X3")|$(nj 'console.log(H.rows(H.rd(process.argv[1])).filter(r=>r.sec=="docs").length)' "$X3/docs/readable/design/index.html" 2>/dev/null)"
X2="$TMP/x2"; mkfx "$X2"; printf '%s\n' '' '#### SH-RT-06 甲地直连' '' '- **常量**：`HOST` = 10.9.8.7' '' '#### SH-RT-07 乙地直连' '' '- **常量**：`HOST` = 10.9.8.7' >>"$X2/$DB"
eq "两条规则的「常量」写同一串要隐去的字：build 报数里「首页与规则表隐去」是 2 处（一个字段一处，不按去重后的串记）" "首页与规则表隐去 2 处" "$(nd build --root "$X2" 2>&1 | grep -o '首页与规则表隐去 [0-9]* 处' | head -1)"

# 24 打死：设计详述加了规则没重出页面而 check 不报（F 节）
printf '%s\n' '' '#### SH-RT-09 偏远加收' >>"$B/$DB"; ck "$B"
eq "设计详述加了一条规则而没重出页面 → check 退出码非 0，有一条 design- 开头的问题点到这一份" "y|y" "$(pk "$DB")"

# 25 打死：规则被当成要 AI 写说明的东西（C 节）——pending 列了 rule: / note put 收下了 rule: 锚点
printf '## table:nope\n一句。\n' >"$TMP/n0.md"; printf '## rule:PR-CAL-01\n一句。\n' >"$TMP/n1.md"; N0=0; nd note put --file "$TMP/n0.md" --root "$B" >/dev/null 2>&1 || N0=$?; N1=0; nd note put --file "$TMP/n1.md" --root "$B" >/dev/null 2>&1 || N1=$?
eq "没有 AI 写的说明：pending 里没有 rule: 开头的待办；note put 交 rule:PR-CAL-01 被拒（退出码非 0，且与交一个不存在的锚点 table:nope 相同）、没有落盘" "0|y|y|n" \
  "$(nd pending --root "$B" 2>/dev/null | grep -c 'rule:' || true)|$([ "$N1" != 0 ] && echo y || echo n)|$([ "$N1" = "$N0" ] && echo y || echo n)|$(yn grep -rqF PR-CAL-01 "$B/docs/readable-src")"

# 照实记下、不下断言（契约没写这一种）：第一份设计详述没有现行规则时设 design-rule-drop
E="$TMP/e"; mkfx "$E"; R=$E; w docs/design/0-空-设计.md '# 空白设计' '' '## 2. 规则'; bd "$E"; HE=$(hs "$E"); ERC=0; READABLE_FAIL_AT=design-rule-drop nd build --root "$E" >"$TMP/eo" 2>&1 || ERC=$?
echo "  [NOTE] 第一份没有现行规则时设 design-rule-drop：不带注入 build 退出码 ${RB}；带注入退出码 ${ERC}、页面$(sm "$HE" "$(hs "$E")")；输出首行：$(head -1 "$TMP/eo" | cut -c1-160)"

echo "===== test-readable-design-pages: PASS=$PASS FAIL=$FAIL SKIPPED=$SKIP ====="
[ "$FAIL" -eq 0 ]
