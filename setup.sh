#!/usr/bin/env bash
# setup.sh — 把 cc-base 框架资产注入式安装到 target 项目（Mac/Linux）。
# 用法：./setup.sh [--dry-run] [target_dir]    不给 target 默认当前目录 "."
# 流程：逐段校验 target 路径 → 上独占锁 + 落维护标记 → 复制 .claude 框架文件（跳过运行时产物）→
#   settings.json 合并（有 jq 自动 merge：框架 hook 的位置与字段跟模板、缺的补上，用户条目不动；无 jq 降级：
#   新 target 直接复制，已有 settings 备份 .bak + 打印手工合并指引，不静默覆盖）→ 备份 .bak → 清标记与锁。
# --dry-run：一个字节都不写，只把 create / update / conflict / skip 四类计划打到 stdout。settings.json 那一项
#   按真装的每一步在临时副本上算一遍、与现状按 JSON 比，不拿模板与目标逐字节比。
# --hook-form exec|string：settings.json 里框架 hook 的注册形态。不传时沿用目标已有的形态（目标没有 settings
#   或读不出就是 exec：不经 shell、三平台逐字相同）；显式传了以它为准。
#   string 是给 Cursor 的（它不认 args 键）：装完 merge + fix-platform 之后跑 hook-form.mjs --to string。
set -u

die() {
  printf 'setup: %s\n' "$1" >&2
  exit 1
}

# 拼错的选项曾经是最贵的一种「成功」：`--dryrun` 不在选项表里，就被当成 target 收下，
# 于是一次本该只算不写的演练把 240 个文件真装进了 /tmp/x。以 - 开头的东西一律不许当路径，
# 报清楚合法选项、退 2（和 die 的 1 分开，让调用方分得出「参数用错」和「装到一半失败」）。
usage_die() {
  printf 'setup: %s\n' "$1" >&2
  printf '用法：setup.sh [-win|-mac|-ubt] [--dry-run] [--with-tests] [--with-harness] [--hook-form exec|string] [target_dir]\n' >&2
  printf '合法选项：-win  -mac  -ubt  --dry-run  --with-tests  --with-harness  --hook-form exec|string\n' >&2
  exit 2
}

need_cmd() {
  command -v "$1" >/dev/null 2>&1 || die "缺少必需命令：$1"
}

# --- target 路径逐段校验 ---
# 只挡 `..` 是不够的：一条路径里还有一堆段能把安装砸出打不开的目录——控制字符、Windows 三类
# 禁忌（非法字符 <>:"|?* / 保留设备名 / 段尾的点与空格）、超长段、深到离谱的嵌套。这些在 Linux
# 上建得出来，同一棵树搬到 Windows 就废了，装完才发现比装不上贵。
# 必须跑在任何 mkdir 之前——「拒绝了但目录已经建了一半」不叫拒绝。
WIN_BAD_CHARS='<>:"|?*'
WIN_RESERVED='con prn aux nul com1 com2 com3 com4 com5 com6 com7 com8 com9 lpt1 lpt2 lpt3 lpt4 lpt5 lpt6 lpt7 lpt8 lpt9'
MAX_SEG_BYTES=255
MAX_SEGS=64
validate_target() {
  local target=$1 rest oldifs seg lower ch i n count first
  [ -n "$target" ] || die "target 目录不能是空串"
  # 前导 ./ 和单独的 . 是文档写死的默认形态（不给参数就是 "."），先摘掉再逐段查；
  # 照字面拒绝所有 . 段的话，最常用的两种写法当场被砖掉。
  rest=$target
  case "$rest" in
    .) return 0 ;;
    ./*) rest=${rest#./} ;;
  esac
  # 按 / 切段后立刻把 IFS 和 glob 还原，后面的检查在干净环境里跑。set -f 是必需的：
  # 段里可能有 * ?，不关 glob 的话切分那一下会拿它们去匹配当前目录。
  oldifs=$IFS
  set -f
  IFS='/'
  # shellcheck disable=SC2086  # 这里就是要 word splitting
  set -- $rest
  IFS=$oldifs
  set +f
  count=0
  for seg in "$@"; do
    [ -n "$seg" ] && count=$((count + 1))
  done
  [ "$count" -le "$MAX_SEGS" ] \
    || die "target 路径段数过多：$count 段，上限 $MAX_SEGS 段（嵌套这么深多半是路径拼错了）：$target"
  first=1
  for seg in "$@"; do
    [ -n "$seg" ] || continue
    # Windows 盘符（C: 这一段）只在开头合法，放行后面的按普通段查
    if [ "$first" = "1" ]; then
      first=0
      case "$seg" in [A-Za-z]:) continue ;; esac
    fi
    case "$seg" in
      ..) die "target 路径不安全：段 '..' 会把文件写到目标之外（${target}）" ;;
      .) die "target 路径不合法：路径中间出现 '.' 段（${target}）；相对路径只允许开头的 ./" ;;
    esac
    if [ -n "$(printf '%s' "$seg" | LC_ALL=C tr -dc '\001-\037\177')" ]; then
      die "target 路径段含控制字符（control char）：段 [$seg]（${target}）"
    fi
    i=0
    n=${#WIN_BAD_CHARS}
    while [ "$i" -lt "$n" ]; do
      ch=${WIN_BAD_CHARS:$i:1}
      case "$seg" in
        *"$ch"*) die "target 路径段含非法字符 [$ch]（Windows 文件名不许带 ${WIN_BAD_CHARS}）：段 [$seg]（${target}）" ;;
      esac
      i=$((i + 1))
    done
    lower=$(printf '%s' "$seg" | LC_ALL=C tr '[:upper:]' '[:lower:]')
    case " $WIN_RESERVED " in
      *" $lower "*) die "target 路径段是 Windows 保留设备名 [$seg]（con/prn/aux/nul/com1-9/lpt1-9，不分大小写）：$target" ;;
    esac
    case "$seg" in
      *.) die "target 路径段以点结尾（trailing dot，Windows 会把它悄悄吃掉）：段 [$seg]（${target}）" ;;
      *' ') die "target 路径段以空格结尾（trailing space，同上）：段 [$seg]（${target}）" ;;
    esac
    if [ "$(printf '%s' "$seg" | wc -c | tr -d ' ')" -gt "$MAX_SEG_BYTES" ]; then
      die "target 路径单段超长：超过 $MAX_SEG_BYTES 字节（多数文件系统的单段上限）：段 [$seg]（${target}）"
    fi
  done
}

# --- 安装事务：dry-run 计划 / 独占锁 / 维护标记 ---
# 锁：同一个目标被两个 setup 同时写，装出来的树谁也说不清。锁里记 pid——pid 还活着就拒绝，
#   pid 已死是上次崩溃的残留（陈旧锁），接管并在 stderr 说一句，不让自己的残留把目标锁死。
# 标记：安装期间 status=active，正常收尾删掉；中途挂了由 EXIT trap 翻成 interrupted 并附已写
#   文件清单（重装要知道上次写到哪）。doctor.sh 和 SessionStart 横幅都看这个文件。
# 两者都住在 .claude/.runtime/（排除表已挡，不入装），装完连空目录一起清掉。
DRY_RUN=0
HOOK_FORM=""
WITH_TESTS=0
WITH_HARNESS=0
TARGET_ROOT=""
RUNTIME_DIR=""
LOCK_FILE=""
MARKER_FILE=""
INSTALL_DONE=0
WRITE_COUNT=0
WRITTEN_LIST=""
STARTED_AT=$(date -u +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || echo unknown)
PLAN_CREATE=0
PLAN_UPDATE=0
PLAN_CONFLICT=0
PLAN_SKIP=0

plan_note() {
  case "$1" in
    create) PLAN_CREATE=$((PLAN_CREATE + 1)) ;;
    update) PLAN_UPDATE=$((PLAN_UPDATE + 1)) ;;
    conflict) PLAN_CONFLICT=$((PLAN_CONFLICT + 1)) ;;
    skip) PLAN_SKIP=$((PLAN_SKIP + 1)) ;;
  esac
  # 计划打 stdout：stderr 是给人看的告警，计划是给人核对的产物
  [ "$DRY_RUN" = "1" ] && printf '  %-8s %s\n' "$1" "$2"
  return 0
}

# 目标已有该文件时按内容分 update/skip，没有就是 create。settings.json、MANIFEST、feedback INDEX 这三个
# 不归 copy_claude_tree 管，dry-run 里不能凭空少报：MANIFEST 是整份复制，用这个；settings.json 是合并出来的，
# 拿模板与目标逐字节比会把「装完一字不差」也报成 update，计划由 plan_settings 算；INDEX 只在没有时才建。
plan_pair() {
  if [ ! -e "$2" ]; then
    plan_note create "$3"
  elif cmp -s "$1" "$2"; then
    plan_note skip "$3"
  else
    plan_note update "$3"
  fi
}

# 每写一个文件记一笔（中断留痕用）。CC_SETUP_FAIL_AFTER=N 是测试用的故障注入口：第 N 次写入后
# 强制失败，用来验中断留痕；没设这个变量时整段不生效。
note_write() {
  WRITE_COUNT=$((WRITE_COUNT + 1))
  WRITTEN_LIST="${WRITTEN_LIST}${1#"$TARGET_ROOT"/}
"
  case "${CC_SETUP_FAIL_AFTER:-}" in
    ''|*[!0-9]*) return 0 ;;
  esac
  [ "$WRITE_COUNT" -lt "$CC_SETUP_FAIL_AFTER" ] \
    || die "CC_SETUP_FAIL_AFTER=$CC_SETUP_FAIL_AFTER 故障注入生效：写完第 $WRITE_COUNT 个文件后强制中止"
}

write_marker() {
  local files
  [ -n "$MARKER_FILE" ] || return 0
  files=$(printf '%s' "$WRITTEN_LIST" | sed 's/\\/\\\\/g; s/"/\\"/g; s/^/"/; s/$/",/' | tr -d '\n')
  printf '{"status": "%s", "pid": %s, "startedAt": "%s", "written": [%s]}\n' \
    "$1" "$$" "$STARTED_AT" "${files%,}" >"$MARKER_FILE" 2>/dev/null || true
}

# die / 故障注入 / 意外退出都会走到这里：标记翻 interrupted 留在原地，锁一律释放（持锁的是本
# 进程，本进程都要没了）。不调 exit，免得把原来的退出码顶掉。
on_exit() {
  [ -n "$MARKER_FILE" ] || return 0
  [ "$INSTALL_DONE" = "1" ] || write_marker interrupted
  [ -z "$LOCK_FILE" ] || rm -f "$LOCK_FILE"
}
trap on_exit EXIT

# 锁的创建必须是原子的：旧写法「先 [ -f ] 判存在、再 printf > 写入」是两步，两个 setup
# 同时起就能双双通过存在性判断、各写一次锁，双双以为自己持锁往下装（实测约 8% 命中）。
# 改用 set -o noclobber：开着它时 `>` 对已存在的文件直接失败（底下是 O_CREAT|O_EXCL），
# 判存在与写入合成一次系统调用，抢不到的那个当场就知道自己没拿到。
# 选 noclobber 而不是 mkdir 目录形态：锁还是同一个路径上的一个普通文件——陈旧锁读 pid、
# 装完 rm -f、doctor 与 tests 里那些按文件形态判的地方全都不用跟着改，改动面只落在这个函数里。
acquire_lock() {
  local lock="$RUNTIME_DIR/install.lock" pid try=0
  mkdir -p "$RUNTIME_DIR" || die "无法创建运行态目录：$RUNTIME_DIR"
  while :; do
    try=$((try + 1))
    # noclobber 只开在子 shell 里：不把这个选项漏给后面的复制流程（那边 > 覆盖是正常操作）。
    if (set -o noclobber; printf '{"pid": %s, "startedAt": "%s"}\n' "$$" "$STARTED_AT" >"$lock") 2>/dev/null; then
      LOCK_FILE=$lock
      return 0
    fi
    # 没抢到有两种可能：锁已经在那儿（正常竞争），或者压根写不进去（权限 / 磁盘满）。
    # 后者路径上不会有锁，别把写不进去误报成「别人持锁」。
    [ -e "$lock" ] || die "无法写入锁文件：$lock"
    pid=$(sed -n 's/.*"pid"[[:space:]]*:[[:space:]]*\([0-9][0-9]*\).*/\1/p' "$lock" 2>/dev/null | head -1)
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      die "另一个 setup 正在写这个目标：锁 $lock 的持有者 pid=$pid 还活着；等它跑完，或确认那个进程已经没了再删锁重试"
    fi
    printf 'setup: 陈旧锁（stale）%s：持有者 pid=%s 已不存在，接管；上一次安装多半是崩在半路的。\n' \
      "$lock" "${pid:-未知}" >&2
    # 接管陈旧锁是「删掉重抢」而不是「直接覆盖」：覆盖就又变回两步。删完到重抢之间锁被
    # 别人先建走时，下一圈会重新读 pid 判活，不会误以为自己持锁。
    rm -f "$lock" || die "无法清除陈旧锁：$lock"
    # 重抢有上限：清了又被抢走、连着几回都拿不到，说明旁边有人持续抢占，
    # 报错退出好过在这儿无界空转。
    [ "$try" -lt 3 ] || die "反复抢不到安装锁：$lock 已清除陈旧锁 $try 次仍被抢占；确认没有别的 setup 在跑再重试"
  done
}

start_marker() {
  MARKER_FILE="$RUNTIME_DIR/install.marker"
  write_marker active
  [ -f "$MARKER_FILE" ] || die "无法写入维护标记：$MARKER_FILE"
}

# 正常收尾：标记和锁都删掉，连空的 .runtime 一起清（tests/test-setup.sh ⑤ 按 -e 判目录，
# 留个空壳会让「运行态目录不入装」那条当场红）。目录里还有别的运行态文件时 rmdir 自然失败，不强删。
finish_install() {
  INSTALL_DONE=1
  [ -z "$MARKER_FILE" ] || rm -f "$MARKER_FILE"
  MARKER_FILE=""
  [ -z "$LOCK_FILE" ] || rm -f "$LOCK_FILE"
  LOCK_FILE=""
  [ -z "$RUNTIME_DIR" ] || rmdir "$RUNTIME_DIR" 2>/dev/null || true
}

copy_file() {
  local src=$1 dest=$2 mode=${3:-}
  mkdir -p "$(dirname "$dest")" || die "无法创建目录：$(dirname "$dest")"
  if [ -e "$dest" ] && ! cmp -s "$src" "$dest"; then
    cp -p "$dest" "$dest.bak" || die "无法备份 $dest"
    printf 'backup: %s.bak\n' "$dest"
  fi
  cp -p "$src" "$dest" || die "无法复制 $src → $dest"
  [ -n "$mode" ] && chmod "$mode" "$dest"
  note_write "$dest"
}

# --with-tests / --with-harness 各自另起一段 find，整目录直拷，不经过 copy_claude_tree 主循环里
# 那段由 gen-exclusions.mjs 生成的 @exclusions 分支（那段本身把 harness/ext/* 与 tests/* 整棵
# continue 掉，对这两支线没用——它们要装的恰恰就是这两棵子树）。这里另起一个判定函数，同样由
# gen-exclusions.mjs 生成（harness/exclusions.json 里 optionalLeaf:true 标记的那批：与目录深度
# 无关的「叶子级」项——.DS_Store / *.bak / state/* 等），不再手写第二份口径（progress.md TODO #82；
# 此前手写过一版，json 加条目不会自动同步过来，两处会漂移）。
is_optional_excluded() {
  case "$1" in
    # @exclusions:optional-begin （由 .claude/scripts/gen-exclusions.mjs 从 harness/exclusions.json 生成，手改会被 --check 抓出）
    signals.jsonl) return 0 ;;  # evolution 运行态信号队列
    */signals.jsonl) return 0 ;;  # evolution 运行态信号队列
    *.bak) return 0 ;;  # 安装器产物
    *.framework-new) return 0 ;;  # 安装器产物
    .DS_Store) return 0 ;;  # macOS 目录元数据（每层都会长，.gitignore 同条）
    */.DS_Store) return 0 ;;  # macOS 目录元数据（每层都会长，.gitignore 同条）
    Thumbs.db) return 0 ;;  # Windows 缩略图缓存（.gitignore 同条）
    */Thumbs.db) return 0 ;;  # Windows 缩略图缓存（.gitignore 同条）
    *.swp) return 0 ;;  # vim 交换文件（.gitignore 同条）
    */state/*|state/*) return 0 ;;  # 运行态子目录（如 harness/ext/state/）不随可选包分发；main 树里 harness/state/* 等已有专门条目管，这条只供 --with-tests / --with-harness 用，不进主循环三张表
    # @exclusions:optional-end
    *) return 1 ;;
  esac
}

# --- 框架核心层 vs 项目私有层（FRAMEWORK-MANIFEST.txt）---
# 目标侧旧 MANIFEST 记录了上次安装时各框架文件的 SHA（LF 归一化后 sha256，抗 autocrlf）。
# 覆盖前对照：目标文件 == 旧框架版本 → 安全覆盖升级；用户改过或无旧 MANIFEST → 不覆盖，
# 落 <name>.framework-new 供手工合并。不在清单里的目标侧文件 = 私有层，一律不动。
norm_sha() { tr -d '\r' <"$1" | sha256sum | awk '{print $1}'; }

OLD_MANIFEST=""          # 目标侧旧 MANIFEST 路径（存在时）
FRAMEWORK_NEW_LIST=""    # 本次落 .framework-new 的文件列表（换行分隔）

manifest_sha_of() {
  # $1=rel 路径；从旧 MANIFEST 查该文件上次安装时的 SHA，查不到输出空
  [ -n "$OLD_MANIFEST" ] || return 0
  awk -F '\t' -v p="$1" '$0 !~ /^#/ && $1 == p { print $2; exit }' "$OLD_MANIFEST"
}

# --- 可选包自己的清单（FRAMEWORK-MANIFEST-OPTIONAL.txt，只在用过 --with-tests / --with-harness
#   的目标里出现）---
# tests/* 与 harness/ext/* 有意不进 FRAMEWORK-MANIFEST.txt（gen-manifest.sh 的排除表，见上方
# copy_claude_tree 的 @exclusions 分支），这是主循环清单的既有口径，不因为可选包要用 old_sha
# 就去改它。可选包在目标侧自己另记一份账：装的时候把每个文件（来自 SRC 的当前哈希）记进目标的
# FRAMEWORK-MANIFEST-OPTIONAL.txt；下次装时先读这份账当 old_sha 来源，读完再整份重写——重写覆盖
# 本次实际处理过的 rel（用当前 SRC 哈希），本次没碰到的 rel（比如只跑 --with-harness 时之前
# --with-tests 留下的 tests/* 记录）原样保留，不清空（progress.md TODO #81 收口 reviewer HIGH-1：
# 此前没有这份账，old_sha 永远查不到，update 分支是死代码，src 升级、用户没碰过的文件也被当
# conflict 处理）。没跑过任何可选包开关时这个文件不存在，也不创建，读它按"查不到"处理、不报错。
OLD_OPTIONAL_MANIFEST=""  # 目标侧旧可选包清单路径（存在时）
NEW_OPTIONAL_ENTRIES=""   # 本次实际处理过的可选包文件：rel<TAB>sha（来自 SRC 当前内容），换行分隔

optional_manifest_sha_of() {
  # $1=rel 路径；从旧可选包清单查该文件上次安装时的 SHA，查不到输出空
  [ -n "$OLD_OPTIONAL_MANIFEST" ] || return 0
  awk -F '\t' -v p="$1" '$0 !~ /^#/ && $1 == p { print $2; exit }' "$OLD_OPTIONAL_MANIFEST"
}

# 把本次处理过的可选包文件（NEW_OPTIONAL_ENTRIES）与旧清单里本次没碰到的行合并，整份重写进
# 目标的 FRAMEWORK-MANIFEST-OPTIONAL.txt；dry-run 或本次压根没跑任何可选包开关（entries 为空）
# 时什么都不做——不能在没装可选包的安装上凭空造出这个文件。
write_optional_manifest() {
  local dest_dir=$1 out="$1/FRAMEWORK-MANIFEST-OPTIONAL.txt" tmp
  [ "$DRY_RUN" = "1" ] && return 0
  [ -n "$NEW_OPTIONAL_ENTRIES" ] || return 0
  tmp=$(mktemp) || die "无法创建临时文件"
  {
    printf '%s\n' "$NEW_OPTIONAL_ENTRIES" | grep -v '^$'
    if [ -n "$OLD_OPTIONAL_MANIFEST" ] && [ -f "$OLD_OPTIONAL_MANIFEST" ]; then
      grep -v '^#' "$OLD_OPTIONAL_MANIFEST" | grep -v '^$'
    fi
    # awk 的 !seen[$1]++ 保留首次出现——本次处理过的行排在前面先占坑，旧清单里同 key 的行
    # 因此被丢弃，未被本次碰到的 key 才从旧清单里保留下来
  } | awk -F '\t' '!seen[$1]++' | LC_ALL=C sort >"$tmp"
  {
    printf '# cc-base FRAMEWORK-MANIFEST-OPTIONAL（可选包清单：--with-tests / --with-harness 装出的\n'
    printf '# tests/* 与 harness/ext/*，由 setup.sh / setup.ps1 在目标侧自己记账；源仓\n'
    printf '# FRAMEWORK-MANIFEST.txt 有意不收这些路径，见 gen-manifest.sh 的排除表）\n'
    printf '# algorithm: sha256 of LF-normalized bytes（与主清单同算法）\n'
    printf '# format: <path relative to .claude/>\tsha256\n'
    printf '# 只记这次真正跑过的开关涉及的路径：没跑过 --with-tests 就没有 tests/* 记录，没跑过\n'
    printf '# --with-harness 就没有 harness/ext/* 与对应 rules/* 记录；两个开关分开跑，各自的记录互不清空。\n'
    cat "$tmp"
  } >"$out" || die "无法写入 $out"
  rm -f "$tmp"
  note_write "$out"
}

# 对一对 (src, dest) 做 manifest 分层判定并按需落盘：create（新文件）/ skip（内容相同）/
# update（目标 == 旧记录版本，安全覆盖升级，copy_file 仍留 .bak）/ conflict（用户改过或查不到
# 历史记录，不覆盖，落 .framework-new 供手工合并）。主循环（copy_claude_tree 下方）与
# --with-tests / --with-harness 两条可选包支线共用本函数——这是覆盖语义"对等"的落地点，不为
# 可选包另写一份判定（progress.md TODO #81）。
# $1=src 实际文件 $2=dest 实际路径 $3=展示用 label（dry-run 打印，形如 .claude/xxx）
# $4=用于落 .framework-new 时记账的 rel 路径 $5=old_sha——调用方按自己的清单来源算好传进来：
# 主循环传 manifest_sha_of（查 FRAMEWORK-MANIFEST.txt），可选包两条支线传
# optional_manifest_sha_of（查 FRAMEWORK-MANIFEST-OPTIONAL.txt，见上）。查不到旧记录时，
# 内容有差异一律按"未知/已改过"处理，不静默覆盖——首次跑可选包开关的目标就是这种情况。
plan_and_apply() {
  local src=$1 dest=$2 label=$3 rel=$4 old_sha=$5
  if [ -e "$dest" ] && ! cmp -s "$src" "$dest"; then
    if [ -n "$old_sha" ] && [ "$(norm_sha "$dest")" = "$old_sha" ]; then
      plan_note update "$label"  # 目标 == 旧框架版本，安全覆盖升级（copy_file 仍留 .bak）
    else
      # 用户改过（SHA 与旧记录不符）或查不到历史记录（老版本装的 / 目标从没装过这份可选包）→ 不覆盖
      plan_note conflict "$label"
      [ "$DRY_RUN" = "1" ] && return 0
      cp -p "$src" "$dest.framework-new" || die "无法写入 $dest.framework-new"
      FRAMEWORK_NEW_LIST="${FRAMEWORK_NEW_LIST}${rel}
"
      note_write "$dest.framework-new"
      return 0
    fi
  elif [ -e "$dest" ]; then
    plan_note skip "$label"
  else
    plan_note create "$label"
  fi
  [ "$DRY_RUN" = "1" ] && return 0
  copy_file "$src" "$dest"
}

# 复制 .claude 框架树，跳过运行时产物 / 待删 / 机器特定文件；settings.json 不在此复制（走 merge）。
# 下面的排除表另有三份，改这里必须同改：.claude/scripts/gen-manifest.sh 的 case（清单侧同一套口径，
#   分叉了就会出现「装了但不在清单」或「在清单但没装」）、setup.ps1 的 $skip + 目录正则（Windows 安装侧）、
#   .claude/harness/ext/release.mjs MANIFEST_RULES。
# 不共用一份来源是有意的：setup.sh 要能被单独取走对着源码树跑，多一个 source 依赖就多一条装不上的路。
# 四份手工同步的口径由测试兜：.claude/tests/test-setup.sh 的 ⑥ 逐臂比对四份表，
#   .claude/tests/test-release-manifest.sh 造真文件锁生成器与审计者两侧行为一致。
copy_claude_tree() {
  local src_dir=$1 dest_dir=$2 rel src dest
  [ -d "$src_dir" ] || die "源 .claude 不存在：$src_dir"
  [ -f "$dest_dir/FRAMEWORK-MANIFEST.txt" ] && OLD_MANIFEST="$dest_dir/FRAMEWORK-MANIFEST.txt"
  [ -f "$dest_dir/FRAMEWORK-MANIFEST-OPTIONAL.txt" ] && OLD_OPTIONAL_MANIFEST="$dest_dir/FRAMEWORK-MANIFEST-OPTIONAL.txt"
  while IFS= read -r -d '' src; do
    rel=${src#"$src_dir"/}
    case "$rel" in
      # @exclusions:begin （由 .claude/scripts/gen-exclusions.mjs 从 harness/exclusions.json 生成，手改会被 --check 抓出）
      FRAMEWORK-MANIFEST.txt) continue ;;  # 清单自身不入清单
      settings.json) continue ;;  # 天生合并对象，走 merge 逻辑
      settings-windows.json) continue ;;  # 无效产物 / 机器特定
      settings.local.json) continue ;;  # 无效产物 / 机器特定
      .needs-review) continue ;;  # stop-gate 运行时状态
      .needs-review.lock) continue ;;  # stop-gate 运行时状态
      .tdd-exempt) continue ;;  # 闸门运行时标记
      .red-verified) continue ;;  # 闸门运行时标记
      .static-gate) continue ;;  # 闸门运行时标记
      .degraded-review) continue ;;  # 闸门运行时标记
      .fast-mode) continue ;;  # 运行态标记
      .subagent-reminded) continue ;;  # 运行态标记
      .three-file-sync-advised) continue ;;  # 运行态标记
      .tdd-gate-advised) continue ;;  # 运行态标记
      .stop-gate-strikes) continue ;;  # 闸门计数 / 纪元 / 异步校验游标
      .stop-gate-advised) continue ;;  # 闸门计数 / 纪元 / 异步校验游标
      .precompact-block-epoch) continue ;;  # 闸门计数 / 纪元 / 异步校验游标
      .async-verify-last) continue ;;  # 闸门计数 / 纪元 / 异步校验游标
      signals.jsonl) continue ;;  # evolution 运行态信号队列
      */signals.jsonl) continue ;;  # evolution 运行态信号队列
      evidence/*) continue ;;  # 运行态证据目录
      harness/receipts/*) continue ;;  # 大仓治理运行态回执（harness.mjs / catalog 本体照常入清单）
      harness/state/*) continue ;;  # 证据哈希链 + 活跃 task 信封 + 评审会话（本机专属）
      harness/waivers/*) continue ;;  # 结构化 per-check 豁免
      harness/trend/*) continue ;;  # 架构漂移趋势台账（arch-check --record 快照）
      harness/evidence/*) continue ;;  # 每条 check 的原始 stdout/stderr
      harness/ext/*) continue ;;  # 大仓治理引擎：目标项目默认不装，setup --with-harness 才整目录拷，不入清单
      .runtime/*) continue ;;  # supervisor 进程守护运行态（supervisor.mjs 本体照常入清单）
      worktrees/*) continue ;;  # Claude Code sub-agent 的 worktree 隔离副本（整棵仓副本，不是这个仓的框架文件）
      tests/*) continue ;;  # 框架自测：目标项目默认不装（setup --with-tests 才整目录拷），不入清单
      research/*) continue ;;  # 姊妹框架分析等设计底本：框架自己的维护记录，不分发
      agent-memory/*) continue ;;  # 本仓 sub-agent 的战术记忆：审的是本仓，装进别人项目指向不存在的路径
      *.bak) continue ;;  # 安装器产物
      *.framework-new) continue ;;  # 安装器产物
      .DS_Store) continue ;;  # macOS 目录元数据（每层都会长，.gitignore 同条）
      */.DS_Store) continue ;;  # macOS 目录元数据（每层都会长，.gitignore 同条）
      Thumbs.db) continue ;;  # Windows 缩略图缓存（.gitignore 同条）
      */Thumbs.db) continue ;;  # Windows 缩略图缓存（.gitignore 同条）
      *.swp) continue ;;  # vim 交换文件（.gitignore 同条）
      feedback/templates/*) ;;  # 保留模板（框架资产）
      feedback/*/*) ;;  # feedback 子目录其他文件
      feedback/*.md) continue ;;  # 私人经验 + FEEDBACK-INDEX（装后重置为模板）
      # @exclusions:end
    esac
    dest="$dest_dir/$rel"
    plan_and_apply "$src" "$dest" ".claude/$rel" "$rel" "$(manifest_sha_of "$rel")"
  done < <(find "$src_dir" -type f -print0)
  # --with-tests：框架自测整目录照拷，与主循环共用 plan_and_apply——覆盖语义对等（progress.md TODO #81）：
  #   用户改过的测试文件不覆盖、落 .framework-new，未改过的照常更新，新文件 create，相同内容 skip。
  #   此前「框架自测不是用户文件、升级时直接换新」那句口径已废弃：tests/* 不入 FRAMEWORK-MANIFEST.txt，
  #   old_sha 改查 FRAMEWORK-MANIFEST-OPTIONAL.txt（见上方 optional_manifest_sha_of），装过的文件
  #   下次能正确区分"框架升级、用户没碰"（update）与"用户改过"（conflict），不再像早前只要有差异
  #   就一律 conflict（收口 reviewer HIGH-1）。每处理一个文件顺手记一笔进 NEW_OPTIONAL_ENTRIES，
  #   循环结束后 write_optional_manifest 统一落盘。
  if [ "$WITH_TESTS" = "1" ] && [ -d "$src_dir/tests" ]; then
    while IFS= read -r -d '' src; do
      rel=${src#"$src_dir"/}
      case "$rel" in tests/golden/*|tests/fixtures/*|tests/*) ;; *) continue ;; esac
      is_optional_excluded "$rel" && continue
      plan_and_apply "$src" "$dest_dir/$rel" ".claude/$rel" "$rel" "$(optional_manifest_sha_of "$rel")"
      NEW_OPTIONAL_ENTRIES="${NEW_OPTIONAL_ENTRIES}${rel}	$(norm_sha "$src")
"
    done < <(find "$src_dir/tests" -type f -print0)
  fi
  # --with-harness：大仓治理引擎整目录照拷，同 --with-tests 共用 plan_and_apply（覆盖语义对等，见上，
  #   old_sha 同样查 FRAMEWORK-MANIFEST-OPTIONAL.txt）。harness/ext/rules/ 下的两份细则另拷一份进
  #   .claude/rules/：frontmatter 的 path 作用域只在那个目录下被 Claude Code 认，留在 ext/ 里它们谁也
  #   加载不到；只收顶层 .md，嵌套目录（如 rules/nested/x.md）不压平——bash case 的 * 跨 /，直接拿
  #   harness/ext/rules/*.md 去匹配会把 nested/x.md 也吃进来，先剥掉固定前缀再看剩余里有没有 /；这份
  #   rules/ 副本同样走 plan_and_apply、同样记进 NEW_OPTIONAL_ENTRIES（key 用 rules/xxx，不是
  #   harness/ext/rules/xxx，两处各自独立判定、独立记账，互不影响）。
  if [ "$WITH_HARNESS" = "1" ] && [ -d "$src_dir/harness/ext" ]; then
    while IFS= read -r -d '' src; do
      rel=${src#"$src_dir"/}
      is_optional_excluded "$rel" && continue
      plan_and_apply "$src" "$dest_dir/$rel" ".claude/$rel" "$rel" "$(optional_manifest_sha_of "$rel")"
      NEW_OPTIONAL_ENTRIES="${NEW_OPTIONAL_ENTRIES}${rel}	$(norm_sha "$src")
"
      case "$rel" in
        harness/ext/rules/*.md)
          case "${rel#harness/ext/rules/}" in
            */*) : ;;  # 嵌套目录里的规则文档，原样留在 harness/ext/rules/ 下，不压平进 .claude/rules/
            *)
              plan_and_apply "$src" "$dest_dir/rules/${rel##*/}" ".claude/rules/${rel##*/}" \
                "rules/${rel##*/}" "$(optional_manifest_sha_of "rules/${rel##*/}")"
              NEW_OPTIONAL_ENTRIES="${NEW_OPTIONAL_ENTRIES}rules/${rel##*/}	$(norm_sha "$src")
"
              ;;
          esac
          ;;
      esac
    done < <(find "$src_dir/harness/ext" -type f -print0)
  fi
  write_optional_manifest "$dest_dir"
}

merge_settings() {
  local src=$1 dest=$2 tmp named
  mkdir -p "$(dirname "$dest")" || die "无法创建 settings 目录"
  if [ ! -f "$dest" ]; then
    copy_file "$src" "$dest"
    return
  fi
  # 无 jq 降级：target 已有 settings.json 时不静默覆盖——备份 .bak 后保留原文件，打印手工合并指引，
  # 其余资产照常已复制完（不中断安装）。有 jq 仍走下面的自动合并。
  if ! command -v jq >/dev/null 2>&1; then
    cp -p "$dest" "$dest.bak" || die "无法备份 $dest"
    printf 'backup: %s.bak\n' "$dest"
    printf 'setup: 本机无 jq，settings.json 未自动合并（保留你原有的 %s）。\n' "$dest" >&2
    printf 'setup: 请手工把框架 settings.json 里的 hooks 合并进去（来源：%s），\n' "$src" >&2
    printf 'setup: 要点：框架 hook（指向 .claude/hooks/<名>.mjs、名字在模板里注册了的）挪到模板注册它的事件与 matcher 下，\n' >&2
    printf 'setup:       command / args 以外的字段照模板改；模板有、这里没有的补上；你自己的条目连同所在组的 matcher 不动。\n' >&2
    return
  fi
  # target 已有 settings.json：怎么合并见 settings_merge_jq 头上，这里只管落盘、记账、点名。
  tmp=$(mktemp) || die "无法创建临时文件"
  settings_merge_jq settings "$dest" "$src" >"$tmp" || { rm -f "$tmp"; die "无法合并 settings.json"; }
  named=$(settings_merge_jq named "$dest" "$src") || { rm -f "$tmp"; die "无法合并 settings.json"; }
  mv "$tmp" "$dest" || { rm -f "$tmp"; die "无法更新 settings.json"; }
  note_write "$dest"
  # 真装点名：按模板挪走或改了字段的框架 hook（拿走后别处已有一条在对的位置、没补回的也算），没有就不打。
  # dry-run 不走这里，不点名。
  [ -z "$named" ] || printf 'setup: settings.json 按模板同步了框架 hook：%s\n' "$named" >&2
}

# settings.json 合并的 jq 程序，真装（merge_settings）与 dry-run 的计划（simulate_settings）共用这一份。
# $1 要哪样：settings 打合并后的整份 JSON；named 打这次按模板挪走或改了字段的框架 hook 名（去重、按字节序、
# 顿号隔开，没有就是空行）。$2 目标 settings.json，$3 源（模板）。
# 三步：先清掉老版本装的 shell 形态 hook command（.sh / .ps1 都算），再让框架条目跟模板，最后追加 target 尚无的
# exec form command，不动用户其他配置。老安装升级上来后旧形态不再残留报错。
# 判定「历史残留」只认框架形态：command 或 args 任一项指向 .claude/hooks/<name>.sh|.ps1——
# 只认这条路径，不误伤用户自定义 command。
# 跟模板（#129）：认得出 hook 名（口径同下面的去重键）、且这个名字模板里注册了的才是框架条目，其余都是用户条目，
# 连同所在组的 matcher 一概不动。框架条目所在的位置（事件 + 所在组的 matcher）不是模板注册它的任何一处，就从
# 原来的组里拿走——拿空的组、拿空的事件删掉，本来就空的不动；拿走的在 $existing 里就缺了，由补缺那一步补回：
# 追加到模板那个事件的末尾、自成一组、matcher 取模板值。位置对的，command 与 args 以外的键取模板那一条的值，
# 模板没有的删掉，相同的不动、键序不乱；exec form 的条目 args 也取模板那一条的（#167：旧写法 args 只有路径、或带标记的
# 引导代码不是模板那一版的，就此换成模板的当前写法；不带标记的 -e 条目认不出 hook 名，是用户条目，走不到这一步），
# string form 的 command 归形态那一步（hook-form.mjs）管。由来：tdd-gate 的
# matcher 在模板里从 Agent 改成 Agent|Task，老项目按 hook 名认出「已经有了」整条跳过，装完一字不差，Cursor
# 下静默失效（2026-11-06）——只补缺不对齐，模板里已有 hook 的任何改动都到不了老项目。
# 去重键：只有逐字命中两种框架模板之一的条目才按 hook 名（口径同 hook-form.mjs 的 classify）——exec form
# 是 command 为 node、args 最后一项等于 ${CLAUDE_PROJECT_DIR}/.claude/hooks/<name>.mjs，前面要么什么都没有（旧写法），
# 要么恰好是 -e 与一段以 /*cc-base-boot*/ 开头的引导代码（#167 的当前写法，标记之后哪一版都认；不带这个标记的 -e
# 条目是用户自己写的包装，按下面的 command + args 整体认，原样不动——审查 F2），string form 是
# 无 args 键、command 等于 node .claude/hooks/<name>.mjs。两种形态指同一个文件就算同一条，升级一个已是
# string form 的目标才不会再合进一份 exec form 的重复。其余条目按 command + args 整体：exec form 下 command
# 都是字面 node，只比 command 会把它们全判成「已存在」；用户自己写的「同一脚本 + 额外参数」也落在这里，
# 不会被记成框架那条而吃掉框架条目。
settings_merge_jq() {
  jq -r -s --arg want "$1" '
    def is_legacy_hook:
      ([(.command // "")] + ((.args // []) | map(tostring)))
      | any(test("\\.claude[/\\\\]hooks[/\\\\][A-Za-z0-9_-]+\\.(sh|ps1)"));
    def clean_legacy:
      if .hooks then
        .hooks |= with_entries(.value |= map(.hooks |= map(select(is_legacy_hook | not))))
      else . end;
    def hook_name:
      (if .command == "node" and ((.args // null) | type) == "array"
          and ((.args | length) == 1 or ((.args | length) == 3 and .args[0] == "-e" and (.args[1] | type) == "string"
            and (.args[1] | startswith("/*cc-base-boot*/")))) then
        (.args[-1] | tostring | capture("^\\$\\{CLAUDE_PROJECT_DIR\\}/\\.claude/hooks/(?<n>[A-Za-z0-9_-]+)\\.mjs$") | .n)
      elif (has("args") | not) and ((.command // null) | type) == "string" then
        (.command | capture("^node \\.claude/hooks/(?<n>[A-Za-z0-9_-]+)\\.mjs$") | .n)
      else null end) // null;
    def hook_id:
      hook_name as $n
      | if $n then "hook:" + $n
        else (.command // "") + " " + (((.args // []) | map(tostring)) | join(" ")) end;
    def commands: [.. | objects | select((.command? // "") != "") | hook_id] | unique;
    # 位置 = 事件 + 所在组的 matcher：没写 matcher 记 []、写了记 [原值]。"" 与 "*" 都不等于没写，比较区分大小写
    def position($e): [$e, (if has("matcher") then [.matcher] else [] end)];
    # 模板里注册的框架 hook，一处一条 {n: 名字, p: 位置, h: 模板那一条}；同一个名字注册在几处就有几条
    def registry:
      [(.hooks // {}) | objects | to_entries[] | .key as $e | .value | arrays | .[] | objects
        | position($e) as $p | .hooks | arrays | .[] | objects
        | hook_name as $n | select($n != null) | {n: $n, p: $p, h: .}];
    def placed($reg; $n; $p): [$reg[] | select(.n == $n and .p == $p) | .h];
    # 字段跟模板：command 与 args 以外的键取模板那一条的值，模板没有的删掉；已有的键原位改值，键序不动
    def follow_fields($t):
      reduce (keys_unsorted[] | select(. != "command" and . != "args")) as $k (.;
        if ($t | has($k)) then .[$k] = $t[$k] else del(.[$k]) end)
      | reduce ($t | keys_unsorted[] | select(. != "command" and . != "args")) as $k (.;
          if has($k) then . else .[$k] = $t[$k] end);
    # 写法跟模板（#167）：两边都是 exec form 时 args 取模板那一条的；string form 的条目不动，形态归 hook-form.mjs。
    # 走到这里的只有 hook_name 认出的框架条目（旧写法或带 /*cc-base-boot*/ 标记），用户自己写的 -e 包装到不了这一步
    def follow_exec($t): if has("args") and ($t | has("args")) then .args = $t.args else . end;
    def follow($t): follow_fields($t) | follow_exec($t);
    # 框架条目跟模板，出 {s: 同步后的 settings, named: 拿走或改了字段的框架 hook 名（去重、字节序）}
    def sync_framework($reg):
      ($reg | map(.n)) as $names
      | [(.hooks // {}) | objects | to_entries[] | .key as $e | .value | arrays | .[] | objects
          | position($e) as $p | .hooks | arrays | .[] | objects
          | hook_name as $n | select($n != null and ($names | index($n)) != null)
          | placed($reg; $n; $p) as $at
          | if ($at | length) == 0 then $n elif follow($at[0]) != . then $n else empty end] as $named
      | if (.hooks | type) == "object" then
          .hooks |= with_entries(.key as $e
            | if (.value | type) == "array" and (.value | length) > 0 then
                (.value |= map(
                  if type == "object" and (.hooks | type) == "array" and (.hooks | length) > 0 then
                    position($e) as $p
                    | (.hooks |= map(
                        if type == "object" then
                          hook_name as $n
                          | if $n == null or ($names | index($n)) == null then .
                            else placed($reg; $n; $p) as $at
                              | if ($at | length) == 0 then empty else follow($at[0]) end
                            end
                        else . end))
                    | select((.hooks | length) > 0)
                  else . end))
                | select((.value | length) > 0)
              else . end)
        else . end
      | {s: ., named: ($named | unique)};
    .[0] as $tgt0
    | .[1] as $source
    | ($tgt0 | clean_legacy | sync_framework($source | registry)) as $synced
    | $synced.s as $target
    | ($target | commands) as $existing
    | reduce (($source.hooks // {}) | keys_unsorted[]) as $event ($target;
        reduce (($source.hooks[$event] // [])[]) as $group (.;
          ($group.hooks // []
            | map(select(hook_id as $id | ((.command // "") != "" and (($existing | index($id)) | not)))))
          as $new_hooks
          | if ($new_hooks | length) > 0 then
              .hooks[$event] = ((.hooks[$event] // []) + [($group | .hooks = $new_hooks)])
            else
              .
            end
        )
      )
    | if (has("statusLine") | not) and ($source | has("statusLine")) then .statusLine = $source.statusLine else . end
    | if $want == "named" then $synced.named | join("、") else . end
  ' "$2" "$3"
}

# dry-run 里 settings.json 的计划：目标没有报 create；有的话把真装会走的每一步在 mktemp 的副本上走一遍，与现状
# 按 JSON 比，相同报 skip、不同报 update。步骤与真装同序：合并（没 jq 真装不合并，这里也不合并）→ fix-platform.sh
# 归一状态行（没 python3 跳过）→ 转成 HOOK_FORM（没 node 跳过）。目标里这两个脚本还是旧版，真装跑的是刚拷进去的
# 新版，所以都用源里那一份。目标一个字节不动，也不进写入记账。
plan_settings() {
  local sd=$1 dest=$2 tmpd verdict
  if [ ! -e "$dest" ]; then
    plan_note create ".claude/settings.json"
    return 0
  fi
  # 没 jq：真装不合并，只备份、留原文件、打手工合并要点。计划照样按真装的每一步算（不合并），这里只把这件事说出来
  command -v jq >/dev/null 2>&1 \
    || printf 'setup: dry-run：本机无 jq，真装时 settings.json 不会自动合并，只备份 .bak、留着原文件并给出手工合并要点。\n' >&2
  tmpd=$(mktemp -d) || die "dry-run：无法创建临时目录（算 settings.json 的计划要用）"
  verdict=$(simulate_settings "$sd" "$dest" "$tmpd")
  rm -rf "$tmpd"
  case "$verdict" in
    skip|update) plan_note "$verdict" ".claude/settings.json" ;;
    *) die "dry-run：算不出 settings.json 的计划（原因见上一行）" ;;
  esac
}

# plan_settings 的计算部分，只在 $3（mktemp 出来的目录）里写；算成了打 skip 或 update，哪一步失败就在 stderr
# 说清、什么也不打（它跑在命令替换里，die 退不出主进程，由 plan_settings 收拾临时目录后再停）。
simulate_settings() {
  local sd=$1 dest=$2 tmpd=$3 sim="$3/.claude/settings.json" rc=0
  mkdir -p "$tmpd/.claude" && cp "$dest" "$sim" \
    || { printf 'setup: dry-run 无法把 settings.json 复制到 %s\n' "$tmpd" >&2; return 1; }
  if command -v jq >/dev/null 2>&1; then
    { settings_merge_jq settings "$sim" "$sd/.claude/settings.json" >"$sim.new" && mv "$sim.new" "$sim"; } \
      || { printf 'setup: dry-run 合并 settings.json 失败（真装会在这一步停下）\n' >&2; return 1; }
  fi
  if [ -f "$sd/.claude/scripts/fix-platform.sh" ] && command -v python3 >/dev/null 2>&1; then
    ( cd "$tmpd" && CLAUDE_PROJECT_DIR="$tmpd" bash "$sd/.claude/scripts/fix-platform.sh" ) >/dev/null \
      || printf 'setup: dry-run 里 fix-platform.sh 失败；真装时这一步失败照样往下走，计划也接着算\n' >&2
  fi
  if command -v node >/dev/null 2>&1; then
    node "$sd/.claude/scripts/hook-form.mjs" --to "$HOOK_FORM" --file "$sim" >/dev/null \
      || { printf 'setup: dry-run 里 hook-form.mjs --to %s 失败（真装会在这一步停下）\n' "$HOOK_FORM" >&2; return 1; }
  fi
  json_same "$dest" "$sim" || rc=$?
  case $rc in
    0) echo skip ;;
    1) echo update ;;
    *) printf 'setup: dry-run 比不了 settings.json 的前后两份（jq、node、python3 都没读成）\n' >&2; return 1 ;;
  esac
}

# 按 JSON 比两份文件：不看排版、不看对象键的先后，数组照顺序。0 相同、1 不同、2 比不了。逐字节相同直接算相同；
# 不同才找工具，jq → node → python3 有哪个用哪个——字节不同说明总有一步改过它，那一步用的工具就在。
json_same() {
  local r
  cmp -s "$1" "$2" && return 0
  if command -v jq >/dev/null 2>&1; then
    r=$(jq -n --slurpfile a "$1" --slurpfile b "$2" '$a == $b') || return 2
  elif command -v node >/dev/null 2>&1; then
    r=$(node -e '
      const fs = require("fs");
      const canon = (v) => Array.isArray(v) ? v.map(canon) : v && typeof v === "object"
        ? Object.keys(v).sort().reduce((o, k) => { o[k] = canon(v[k]); return o; }, {}) : v;
      const [a, b] = process.argv.slice(1, 3)
        .map((f) => JSON.stringify(canon(JSON.parse(fs.readFileSync(f, "utf8").replace(/^﻿/, "")))));
      console.log(a === b);' "$1" "$2") || return 2
  elif command -v python3 >/dev/null 2>&1; then
    r=$(python3 -c 'import json, sys
a, b = (json.load(open(f, encoding="utf-8-sig")) for f in sys.argv[1:3])
print("true" if a == b else "false")' "$1" "$2") || return 2
  else
    return 2
  fi
  case "$r" in
    true) return 0 ;;
    false) return 1 ;;
    *) return 2 ;;
  esac
}

main() {
  # 平台参数 -win/-mac/-ubt（默认按 uname 检测）。win → 调 setup.ps1；mac/ubt → 本脚本直接装。
  local platform=""
  local target="."
  while [ $# -gt 0 ]; do
    case "$1" in
      -win) platform="win" ;;
      -mac) platform="mac" ;;
      -ubt) platform="ubt" ;;
      --dry-run) DRY_RUN=1 ;;
      --with-tests) WITH_TESTS=1 ;;
      --with-harness) WITH_HARNESS=1 ;;
      --hook-form)
        [ $# -ge 2 ] || usage_die "--hook-form 后面缺值（exec 或 string）"
        case "$2" in
          exec|string) HOOK_FORM=$2 ;;
          *) usage_die "--hook-form 只认 exec 或 string，收到：$2" ;;
        esac
        shift ;;
      -*) usage_die "未知选项：$1" ;;
      *) target="$1" ;;
    esac
    shift
  done
  [ -z "$platform" ] && case "$(uname -s)" in
    Darwin) platform="mac" ;;
    Linux) platform="ubt" ;;
    MINGW*|MSYS*|CYGWIN*) platform="win" ;;
    *) platform="ubt" ;;
  esac
  if [ "$platform" = "win" ]; then
    local sd ps
    sd=$(cd "$(dirname "$0")" && pwd) || die "无法定位脚本目录"
    if command -v pwsh >/dev/null 2>&1; then
      ps=pwsh
    elif command -v powershell.exe >/dev/null 2>&1; then
      ps=powershell.exe
    else
      die "Windows 平台需 pwsh 或 powershell.exe；请在 Windows 跑 setup.sh -win，或本机装 pwsh"
    fi
    # --dry-run 转交时要跟着过去，否则 Windows 侧会真装（开关名不同：ps1 侧是 -DryRun）；
    # --hook-form 同理，ps1 侧是 -HookForm
    if [ "$DRY_RUN" = "1" ]; then
      exec "$ps" -NoProfile -ExecutionPolicy Bypass -File "$sd/setup.ps1" -Target "$target" -DryRun ${HOOK_FORM:+-HookForm "$HOOK_FORM"}
    fi
    exec "$ps" -NoProfile -ExecutionPolicy Bypass -File "$sd/setup.ps1" -Target "$target" ${HOOK_FORM:+-HookForm "$HOOK_FORM"}
  fi
  # jq 可选：有则 settings.json 自动合并；无则降级（新 target 直接复制，已有 settings 备份 .bak + 手工合并指引）
  command -v jq >/dev/null 2>&1 || printf 'setup: 未检测到 jq，settings.json 走无 jq 降级路径。\n' >&2

  validate_target "$target"

  local script_dir source_dir hooks_count skills_count
  script_dir=$(cd "$(dirname "$0")" && pwd) || die "无法定位脚本目录"
  source_dir=$script_dir
  [ -d "$source_dir/.claude" ] || die "脚本目录下无 .claude（请在 cc-base 仓库根运行）"
  TARGET_ROOT=$target
  RUNTIME_DIR="$target/.claude/.runtime"
  if [ "$DRY_RUN" = "1" ]; then
    printf 'dry-run: 只算不写，%s 一个字节都不动\n' "$target"
  else
    mkdir -p "$target" || die "无法创建 target：$target"
    [ -w "$target" ] || die "target 不可写：$target"
    acquire_lock
    start_marker
  fi

  copy_claude_tree "$source_dir/.claude" "$target/.claude"

  # 没显式给 --hook-form 时沿用目标现有的形态：merge 之后新合进来的条目一律是 exec form，不先探就会把一个
  # string form 的 Cursor 项目升成 mixed，新 hook 在 Cursor 下不跑。必须在 merge 之前查（merge 后再查一定是
  # mixed）。mixed 按 string：装完统一成一种形态，比留着混着强。读不出形态当 exec（默认形态），不静默吞：说一句。
  # dry-run 也按这个口径定形态（settings.json 的计划要照它转一遍），只是那时目标里的 hook-form.mjs 还是旧版，
  # 探测用源里那一份；真装时用刚拷进目标的新版。
  if [ -z "$HOOK_FORM" ]; then
    HOOK_FORM="exec"
    if [ -f "$target/.claude/settings.json" ] && command -v node >/dev/null 2>&1; then
      local found form_tool="$target/.claude/scripts/hook-form.mjs"
      [ "$DRY_RUN" = "1" ] && form_tool="$source_dir/.claude/scripts/hook-form.mjs"
      found=$(node "$form_tool" --check --file "$target/.claude/settings.json" 2>/dev/null) || true
      case "$found" in
        string) HOOK_FORM="string" ;;
        mixed)
          HOOK_FORM="string"
          printf 'setup: 目标 settings.json 的 hook 形态是 mixed（exec 与 string 混着），装完统一转成 string。\n' >&2 ;;
        exec|none) ;;
        *) printf 'setup: 读不出目标 settings.json 的 hook 形态，按默认 exec 处理。\n' >&2 ;;
      esac
    fi
  fi

  # dry-run 到此为止：把 copy_claude_tree 没管的三个文件补进计划，打计数，退出
  if [ "$DRY_RUN" = "1" ]; then
    plan_settings "$source_dir" "$target/.claude/settings.json"
    if [ -f "$source_dir/.claude/FRAMEWORK-MANIFEST.txt" ]; then
      plan_pair "$source_dir/.claude/FRAMEWORK-MANIFEST.txt" "$target/.claude/FRAMEWORK-MANIFEST.txt" \
        ".claude/FRAMEWORK-MANIFEST.txt"
    fi
    # 索引只在目标没有时才创建，已有的一律报 skip（真装时保留不动，见下方同款注释）
    if [ -f "$source_dir/.claude/feedback/templates/feedback-index-template.md" ]; then
      if [ -e "$target/.claude/feedback/FEEDBACK-INDEX.md" ]; then
        plan_note skip ".claude/feedback/FEEDBACK-INDEX.md"
      else
        plan_note create ".claude/feedback/FEEDBACK-INDEX.md"
      fi
    fi
    printf 'dry-run: create=%s update=%s conflict=%s skip=%s（conflict 真装时会落 <文件>.framework-new）\n' \
      "$PLAN_CREATE" "$PLAN_UPDATE" "$PLAN_CONFLICT" "$PLAN_SKIP"
    return 0
  fi

  merge_settings "$source_dir/.claude/settings.json" "$target/.claude/settings.json"

  # 装完把新 MANIFEST 复制进目标（下次升级据此区分「框架旧版可覆盖」vs「用户改过不可覆盖」）
  if [ -f "$source_dir/.claude/FRAMEWORK-MANIFEST.txt" ]; then
    copy_file "$source_dir/.claude/FRAMEWORK-MANIFEST.txt" "$target/.claude/FRAMEWORK-MANIFEST.txt"
  fi

  # 汇总本次未覆盖的用户改动文件（新版本已放 .framework-new 供手工合并）
  if [ -n "$FRAMEWORK_NEW_LIST" ]; then
    local fn_count
    fn_count=$(printf '%s' "$FRAMEWORK_NEW_LIST" | grep -c .)
    printf 'setup: %s 个文件用户侧有改动，未覆盖；新版本已放 <文件>.framework-new 供手工合并：\n' "$fn_count" >&2
    printf '%s' "$FRAMEWORK_NEW_LIST" | sed 's/^/setup:   - .claude\//' >&2
  fi

  # feedback 顶层经验已在 copy_claude_tree 跳过；INDEX 只在目标没有时才从模板创建（与 make-release.sh 同源）。
  # 已有的保留不动：下游项目的索引是它自己积累的条目清单，每次升级都用空模板覆盖，
  # 条目就全丢了，进化引擎扫索引找不到任何经验——升级不该是一次静默清空。
  local fb_tpl="$source_dir/.claude/feedback/templates/feedback-index-template.md"
  if [ -f "$fb_tpl" ] && [ ! -e "$target/.claude/feedback/FEEDBACK-INDEX.md" ]; then
    copy_file "$fb_tpl" "$target/.claude/feedback/FEEDBACK-INDEX.md"
  fi

  hooks_count=$(find "$source_dir/.claude/hooks" -maxdepth 1 -type f -name '*.mjs' 2>/dev/null | wc -l | tr -d ' ')
  skills_count=$(find "$source_dir/.claude/skills" -type f 2>/dev/null | wc -l | tr -d ' ')

  # 装完跑 fix-platform.sh 清老安装遗留的 .sh/.ps1 hook + 归一 statusLine（python3 兜底，无 jq 也清）
  if [ -f "$target/.claude/scripts/fix-platform.sh" ] && command -v python3 >/dev/null 2>&1; then
    printf 'setup: 跑 fix-platform.sh 清理历史 .sh/.ps1 残留 + 归一 statusLine...\n' >&2
    ( cd "$target" && CLAUDE_PROJECT_DIR="$target" bash "$target/.claude/scripts/fix-platform.sh" ) >&2 || true
  fi
  # 装完全文件同一形态 = HOOK_FORM（显式传的或探测出来的）：merge 与 fix-platform 按 exec form 产新条目，
  # 最后统一转一遍；目标已是该形态时 converted=0，是空操作。转不成就停下报错，不留半 exec 半 string 的 settings。
  # 没 node：string 是硬错；exec 本来就是 merge 与 fix-platform 的产出形态，跳过、保持原行为。
  if command -v node >/dev/null 2>&1; then
    node "$target/.claude/scripts/hook-form.mjs" --to "$HOOK_FORM" --file "$target/.claude/settings.json" >&2 \
      || die "hook-form.mjs --to $HOOK_FORM 失败，settings.json 形态未转换：$target/.claude/settings.json"
  elif [ "$HOOK_FORM" = "string" ]; then
    die "--hook-form string 需要 node 跑 hook-form.mjs，本机没有 node"
  fi
  finish_install
  printf 'installed: hooks=%s skills=%s target=%s\n' "$hooks_count" "$skills_count" "$target"
  printf '完成。Claude Code 会从 %s/.claude/settings.json 加载 hooks（node 跑 .mjs，三平台同一份）。\n' "$target"
  printf '本机没有 bash（Windows 纯 PowerShell）时改用： pwsh -File setup.ps1 -Target %s\n' "$target"
}

main "$@"
