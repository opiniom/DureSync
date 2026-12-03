#!/usr/bin/env bash
# 구글 로그인이 구글에서 거절되지 않는지 확인한다 (비즈니스 · 기관용 선생님 로그인).  어디서든(내 컴퓨터에서도) 실행:
#   bash scripts/check_google_login.sh            # https://duresync.cloud 를 확인
#   bash scripts/check_google_login.sh https://다른주소
# · 공개 주소만 읽는다(로그인을 실제로 하지는 않는다). 비밀 값은 쓰지 않는다.
# · 구글 콘솔에서 '승인된 리디렉션 URI' 를 추가했는데 반영됐는지, 새 구글 클라이언트로 바꾼 뒤 제대로 동작하는지 볼 때 쓴다.
BASE="${1:-https://duresync.cloud}"; BASE="${BASE%/}"; bad=0
check() {  # 이름 시작주소
  local name="$1" path="$2" g loc
  g="$(curl -s -o /dev/null -w '%{redirect_url}' "$BASE$path")"
  case "$g" in
    "") echo "✗ $name: 서버가 구글로 보내지 않았어요 (구글 로그인 키가 서버에 없거나 서버가 꺼져 있어요)"; bad=1; return;;
    https://accounts.google.com/*) ;;
    *) echo "✗ $name: 예상 밖의 주소로 이동해요 → ${g:0:80}"; bad=1; return;;
  esac
  loc="$(curl -s -o /dev/null -w '%{redirect_url}' "$g")"
  case "$loc" in
    *signin/oauth/error*) echo "✗ $name: 구글이 거절했어요 (redirect_uri_mismatch). 구글 콘솔 '승인된 리디렉션 URI' 에 이 주소를 추가하세요:"; echo "    $(printf '%s' "$g" | sed -n 's/.*redirect_uri=\([^&]*\).*/\1/p' | sed 's/%3A/:/g; s/%2F/\//g')"; bad=1;;
    *accounts.google.com*|"") echo "✓ $name: 구글이 받아 줬어요";;
    *) echo "? $name: 확인하지 못했어요 → ${loc:0:80}"; bad=1;;
  esac
}
echo "확인 대상: $BASE"
check "비즈니스 로그인    " "/api/auth/google/login"
check "기관용 선생님 로그인" "/api/inst/auth/google/login"
[ "$bad" = 0 ] && echo "모두 정상이에요." || echo "※ 위 ✗ 항목을 고친 뒤 몇 분 지나 다시 실행하세요."
exit "$bad"
