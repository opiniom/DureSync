#!/usr/bin/env bash
# 구글 로그인 키(클라이언트 ID · 비밀번호)를 새 구글 클라이언트 값으로 바꾼다.   서버에서:  bash ~/code-lounge/scripts/switch_google_client.sh
# · 값은 물어서 입력받는다 — 비밀번호(Client secret)는 화면에 보이지 않고, 명령 기록(history)에도 남지 않는다
# · 바꾸기 전에 .env 를 .env.bak-날짜 로 복사해 둔다. 문제가 생기면 한 줄로 되돌린다:  bash scripts/switch_google_client.sh --rollback
# · 로그인 중인 사용자는 로그아웃되지 않는다 (로그인 증표는 우리 서버가 만든 것). 기존 가입자는 이메일로 찾아서 그대로 이어진다
# · 끝나면 구글 로그인이 거절되지 않는지 자동으로 확인한다 (scripts/check_google_login.sh)
# · 옵션: --no-restart (파일만 바꾸고 서버는 다시 시작하지 않는다)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="${ENV_FILE:-$ROOT/.env}"
restart="yes"; rollback="no"
for a in "$@"; do case "$a" in --no-restart) restart="no";; --rollback) rollback="yes";; *) echo "알 수 없는 옵션: $a"; exit 2;; esac; done
[ -f "$ENV_FILE" ] || { echo ".env 파일이 없어요: $ENV_FILE"; exit 1; }

restart_app() {
  if [ "$restart" = "yes" ]; then echo "서버(app)를 다시 시작해요…"; (cd "$ROOT" && docker compose -f docker-compose.prod.yml up -d --force-recreate app); sleep 8
    bash "$ROOT/scripts/check_google_login.sh" "${PUBLIC_URL:-https://duresync.cloud}" || true
  else echo "※ 적용하려면 서버를 다시 시작하세요:  cd ~/code-lounge && docker compose -f docker-compose.prod.yml up -d --force-recreate app"; fi
}
if [ "$rollback" = "yes" ]; then
  last="$(ls -1t "$ENV_FILE".bak-* 2>/dev/null | head -1 || true)"; [ -n "$last" ] || { echo "되돌릴 백업(.env.bak-…)이 없어요."; exit 1; }
  cp "$ENV_FILE" "$ENV_FILE.before-rollback"; cp "$last" "$ENV_FILE"; echo "되돌렸어요: $(basename "$last") → .env"; restart_app; exit 0
fi

printf "새 Client ID (…apps.googleusercontent.com): "; read -r cid
printf "새 Client secret (입력해도 화면에 안 보여요): "; read -rs csec; echo
case "$cid" in *.apps.googleusercontent.com) ;; *) echo "Client ID 모양이 아니에요 (…apps.googleusercontent.com 으로 끝나야 해요)."; exit 2;; esac
[ "${#csec}" -ge 10 ] || { echo "Client secret 이 너무 짧아요."; exit 2; }
case "$cid$csec" in *$'\r'*|*" "*|*'"'*|*"'"*) echo "값에 공백이나 따옴표가 들어 있어요. 구글 화면에서 복사한 값 그대로 다시 넣어 주세요."; exit 2;; esac

cp "$ENV_FILE" "$ENV_FILE.bak-$(date +%Y%m%d-%H%M%S)"
setkey() {  # 이름 값
  if grep -q "^$1=" "$ENV_FILE"; then
    tmp="$(mktemp)"; awk -v k="$1" -v v="$2" 'BEGIN{FS=OFS="="} $1==k && !done {print k "=" v; done=1; next} {print}' "$ENV_FILE" > "$tmp"; cat "$tmp" > "$ENV_FILE"; rm -f "$tmp"
  else
    [ -n "$(tail -c1 "$ENV_FILE")" ] && echo >> "$ENV_FILE"; echo "$1=$2" >> "$ENV_FILE"
  fi
}
setkey GOOGLE_CLIENT_ID "$cid"; setkey GOOGLE_CLIENT_SECRET "$csec"
echo "바꿨어요: GOOGLE_CLIENT_ID=${cid:0:12}…  GOOGLE_CLIENT_SECRET=(숨김)   · 이전 값은 .env.bak-… 에 있어요"
restart_app
