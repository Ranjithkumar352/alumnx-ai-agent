"""Finds out who is calling, using their Supabase login token."""
import httpx
from fastapi import Depends, Header, HTTPException

from . import config


def signed_in(authorization: str = Header(default="")) -> dict:
    """Return the user's Supabase account, or reject the request."""
    if not authorization.startswith("Bearer "):
        raise HTTPException(401, "Please sign in.")
    try:
        reply = httpx.get(
            f"{config.SUPABASE_URL}/auth/v1/user",
            headers={"Authorization": authorization, "apikey": config.SUPABASE_PUBLISHABLE_KEY},
            timeout=15,
        )
    except httpx.HTTPError:
        raise HTTPException(503, "The sign-in service is not responding. Please try again.")
    if reply.status_code != 200:
        raise HTTPException(401, "Your session has expired. Please sign in again.")
    return reply.json()


def current_user(account: dict = Depends(signed_in)) -> str:
    return account["id"]


def is_admin(account: dict) -> bool:
    return not account.get("is_anonymous") and (account.get("email") or "").lower() in config.ADMIN_EMAILS


def dashboard_access(authorization: str = Header(default="")) -> None:
    if config.PUBLIC_DASHBOARD:
        return
    if not is_admin(signed_in(authorization)):
        raise HTTPException(403, "Only the Alumnx team can open the dashboard.")
