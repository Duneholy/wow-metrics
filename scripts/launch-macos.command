#!/bin/bash
set -eu

export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
project_root="$(cd -- "$(dirname -- "$0")/.." && pwd)"
api_port=4000
web_port=5173
api_url="http://127.0.0.1:$api_port"
web_url="http://127.0.0.1:$web_port"
log_dir="$HOME/Library/Logs/Titan Portfolio"

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

http_matches() {
  /usr/bin/curl --noproxy '*' -fsS --max-time 1 "$1" 2>/dev/null | /usr/bin/grep -Fq "$2"
}

api_ready() { http_matches "$api_url/auth/status" '"hasUsers"'; }
web_ready() { http_matches "$web_url/" '<title>Titan Portfolio</title>'; }
app_ready() { api_ready && web_ready && http_matches "$web_url/api/auth/status" '"hasUsers"'; }

wait_and_open() {
  for ((attempt=0; attempt<60; attempt++)); do
    if app_ready; then
      /usr/bin/open "$web_url/"
      return
    fi
    /bin/sleep 0.5
  done
  fail "Titan Portfolio не запустился. Журналы запуска находятся в $log_dir"
}

start_server() {
  local folder="$1" port="$2"
  shift 2
  if /usr/sbin/lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
    fail "Порт $port уже занят другим процессом или сервер ещё запускается."
  fi
  (
    cd -- "$project_root/$folder"
    exec /usr/bin/nohup npm run dev "$@"
  ) </dev/null >>"$log_dir/$folder.log" 2>&1 &
}

if app_ready; then
  /usr/bin/open "$web_url/"
  exit
fi

command -v node >/dev/null && command -v npm >/dev/null || fail 'Для запуска нужен Node.js с npm.'
[[ -x "$project_root/backend/node_modules/.bin/tsx" && -x "$project_root/frontend/node_modules/.bin/vite" ]] \
  || fail "Установите зависимости по инструкции macOS в $project_root/README.md"
mkdir -p -- "$log_dir"
lock_dir="$log_dir/launch.lock"
if ! mkdir -- "$lock_dir" 2>/dev/null; then
  wait_and_open
  exit
fi
trap 'rmdir -- "$lock_dir"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

api_ready || PORT="$api_port" start_server backend "$api_port"
web_ready || start_server frontend "$web_port" -- --port "$web_port"
wait_and_open
