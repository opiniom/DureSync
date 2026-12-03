"""기관용 관리자 코드(6자리) 관문.

기관용 관리 화면은 비즈니스 관리자 페이지처럼 두 겹으로 지킨다:  ① 관리자 이메일로 구글 로그인  +  ② 6자리 관리자 코드.
규칙(쉬운 코드 거절 · 5번 틀리면 잠금)은 비즈니스(services/admin_gate.py)와 같은 함수를 쓰고,
코드 · 확인 토큰 · 잠금 횟수는 비즈니스와 따로다. 코드는 bcrypt 해시로만 기관용 DB 에 저장한다.
잊었다면 서버에서  scripts/reset_admin_code.py --inst  로 지우고 다시 정한다.
"""
from datetime import datetime
from typing import Optional

import jwt
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from config import settings
from inst_db import get_inst_db
from inst_models import InstSetting, InstUser
from services.admin_gate import GATE_MSG, GATE_TTL, check_code, lock_left, validate_code   # noqa: F401  (라우터가 함께 쓴다)
from services.auth_service import hash_password
from services.inst_auth import require_inst_admin

GATE_HEADER = "X-Inst-Admin-Token"


def lock_key(user_id: int) -> str:
    return f"inst:{user_id}"               # 비즈니스 사용자 번호와 잠금 횟수가 섞이지 않게


async def _get(db: AsyncSession, key: str) -> Optional[str]:
    row = (await db.execute(select(InstSetting).where(InstSetting.key == key))).scalar_one_or_none()
    return row.value if row else None


async def _put(db: AsyncSession, key: str, value: Optional[str], by: Optional[int]) -> None:
    row = (await db.execute(select(InstSetting).where(InstSetting.key == key))).scalar_one_or_none()
    if row is None:
        db.add(InstSetting(key=key, value=value, updated_by=by))
    else:
        row.value = value; row.updated_at = datetime.utcnow(); row.updated_by = by


async def code_state(db: AsyncSession):
    """(코드 해시 또는 None, 버전)"""
    return await _get(db, "admin_code_hash"), int(await _get(db, "admin_code_ver") or 0)


async def set_code(db: AsyncSession, code: str, by: int) -> int:
    """새 코드를 저장하고 버전을 올린다(이전 확인 토큰 모두 무효)"""
    _, ver = await code_state(db)
    await _put(db, "admin_code_hash", hash_password(code), by)
    await _put(db, "admin_code_ver", str(ver + 1), by)
    return ver + 1


async def clear_code(db: AsyncSession) -> None:
    _, ver = await code_state(db)
    await _put(db, "admin_code_hash", None, None)
    await _put(db, "admin_code_ver", str(ver + 1), None)


def issue_token(user: InstUser, ver: int) -> str:
    # 'sub' 를 쓰지 않는다 → 로그인 토큰으로는 통하지 않는다
    return jwt.encode({"typ": "inst_gate", "uid": user.id, "ver": ver, "exp": datetime.utcnow() + GATE_TTL}, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def token_ok(token: Optional[str], user: InstUser, ver: int) -> bool:
    if not token:
        return False
    try:
        p = jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
    except jwt.PyJWTError:
        return False
    return p.get("typ") == "inst_gate" and p.get("uid") == user.id and p.get("ver") == ver


async def require_inst_gate(request: Request, user: InstUser = Depends(require_inst_admin), db: AsyncSession = Depends(get_inst_db)) -> InstUser:
    """기관용 관리 API 의 문지기: 관리자 계정 + 관리자 코드 확인 토큰"""
    h, ver = await code_state(db)
    if not h:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "관리자 코드가 아직 설정되지 않았어요.")
    if not token_ok(request.headers.get(GATE_HEADER), user, ver):
        raise HTTPException(status.HTTP_403_FORBIDDEN, GATE_MSG)
    return user
