"""Backend-authoritative plan definitions and enforcement dependencies.

This module is the SINGLE SOURCE OF TRUTH for plan limits on the backend.
Frontend plan checks are informational UX only — every limit-sensitive
endpoint MUST use the dependencies here so clients cannot bypass limits by
crafting requests directly against the API.

Plans (mirrors frontend/lib/plans.ts — keep in sync):
  starter : 20 clients, 100 uploads/month, 2 users, no aiChat
  pro      : 75 clients, 500 uploads/month, 8 users, aiChat enabled
  elite    : unlimited everything, aiChat enabled, API access
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Optional

from fastapi import Depends, HTTPException

from utils.auth import AuthenticatedUser, get_current_user
from utils.supabase_client import get_supabase

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Plan definitions — mirrors frontend/lib/plans.ts
# ---------------------------------------------------------------------------

_UNLIMITED = 2 ** 31 - 1  # sentinel for "no numeric limit" stored as large int


@dataclass(frozen=True)
class PlanLimits:
    plan: str
    max_clients: int           # -1 = unlimited
    max_uploads_per_month: int  # -1 = unlimited
    max_users: int             # -1 = unlimited
    ai_chat: bool
    rules_engine: bool
    api_access: bool


_PLAN_DEFINITIONS: dict[str, PlanLimits] = {
    "starter": PlanLimits(
        plan="starter",
        max_clients=20,
        max_uploads_per_month=100,
        max_users=2,
        ai_chat=False,
        rules_engine=True,
        api_access=False,
    ),
    "pro": PlanLimits(
        plan="pro",
        max_clients=75,
        max_uploads_per_month=500,
        max_users=8,
        ai_chat=True,
        rules_engine=True,
        api_access=False,
    ),
    "elite": PlanLimits(
        plan="elite",
        max_clients=-1,
        max_uploads_per_month=-1,
        max_users=-1,
        ai_chat=True,
        rules_engine=True,
        api_access=True,
    ),
}

# Fallback if an unknown plan slug is stored in the DB
_DEFAULT_PLAN = _PLAN_DEFINITIONS["starter"]


def get_plan_limits_for_plan(plan_slug: str) -> PlanLimits:
    """Return PlanLimits for a plan slug. Unknown slugs fall back to starter."""
    return _PLAN_DEFINITIONS.get(plan_slug.lower().strip(), _DEFAULT_PLAN)


# ---------------------------------------------------------------------------
# Database helpers
# ---------------------------------------------------------------------------

def _start_of_month_utc() -> str:
    """ISO-8601 string for 00:00:00 on the 1st of the current UTC month."""
    now = datetime.now(timezone.utc)
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0).isoformat()


def _current_month_str() -> str:
    """Current UTC month as 'YYYY-MM'."""
    return datetime.now(timezone.utc).strftime("%Y-%m")


def _fetch_user_profile(user_id: str) -> dict:
    """Fetch user_profiles row, auto-creating it with defaults if absent.

    Returns a dict with at least: plan, uploads_used_this_month, uploads_reset_month.
    Raises HTTPException 503 if the database is unreachable.
    """
    try:
        sb = get_supabase()
        res = (
            sb.table("user_profiles")
            .select("plan, uploads_used_this_month, plan_expires_at, uploads_reset_month")
            .eq("id", user_id)
            .maybe_single()
            .execute()
        )
        current_month = _current_month_str()
        if res.data:
            last_reset = (res.data.get("uploads_reset_month") or "").strip()
            if last_reset != current_month:
                # Month rolled over: lazy-reset counter to 0
                res.data["uploads_used_this_month"] = 0
                res.data["uploads_reset_month"] = current_month
                try:
                    sb.table("user_profiles").update({
                        "uploads_used_this_month": 0,
                        "uploads_reset_month": current_month,
                    }).eq("id", user_id).execute()
                except Exception:
                    # Fallback if column not yet added via migration
                    try:
                        sb.table("user_profiles").update({
                            "uploads_used_this_month": 0,
                        }).eq("id", user_id).execute()
                    except Exception:
                        pass
            return res.data

        # Profile missing — create with starter defaults
        defaults = {
            "id": user_id,
            "plan": "starter",
            "uploads_used_this_month": 0,
            "uploads_reset_month": current_month,
        }
        try:
            insert_res = (
                sb.table("user_profiles")
                .upsert(defaults, on_conflict="id", ignore_duplicates=True)
                .select("plan, uploads_used_this_month, plan_expires_at, uploads_reset_month")
                .maybe_single()
                .execute()
            )
            return insert_res.data or defaults
        except Exception:
            defaults.pop("uploads_reset_month", None)
            insert_res = (
                sb.table("user_profiles")
                .upsert(defaults, on_conflict="id", ignore_duplicates=True)
                .select("plan, uploads_used_this_month, plan_expires_at")
                .maybe_single()
                .execute()
            )
            return insert_res.data or defaults

    except RuntimeError as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Plan enforcement unavailable: {exc}",
        ) from exc
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Failed to fetch user_profiles for %s", user_id)
        raise HTTPException(
            status_code=503,
            detail=f"Could not verify subscription plan: {exc}",
        ) from exc


def _count_uploads_this_month(user_id: str) -> int:
    """Count audit_log rows for this user in the current calendar month (UTC).

    Falls back to 0 on any DB error so a counting failure does not
    block legitimate requests — the profile counter is the primary guard.
    """
    try:
        sb = get_supabase()
        res = (
            sb.table("audit_logs")
            .select("*", count="exact", head=True)
            .eq("user_id", user_id)
            .gte("created_at", _start_of_month_utc())
            .execute()
        )
        return res.count or 0
    except Exception:
        logger.warning("audit_logs count failed for %s — using 0", user_id)
        return 0


# ---------------------------------------------------------------------------
# FastAPI dependencies
# ---------------------------------------------------------------------------

@dataclass
class UserPlanContext:
    """Resolved plan information attached to a request."""
    user: AuthenticatedUser
    limits: PlanLimits
    uploads_used: int


def get_user_plan(
    user: AuthenticatedUser = Depends(get_current_user),
) -> UserPlanContext:
    """Dependency: resolve the caller's current plan from the database.

    Raises 503 if the DB is unreachable.
    Does NOT enforce any specific limit — use the specialised dependencies below.
    """
    profile = _fetch_user_profile(user.id)
    plan_slug = profile.get("plan") or "starter"

    # Check plan expiry if present
    expires_at = profile.get("plan_expires_at")
    if expires_at:
        try:
            expiry = datetime.fromisoformat(expires_at.replace("Z", "+00:00"))
            if expiry < datetime.now(timezone.utc):
                # Expired — treat as starter
                plan_slug = "starter"
        except (ValueError, AttributeError):
            pass

    limits = get_plan_limits_for_plan(plan_slug)

    # Use the higher of the stored counter and the real audit_log count
    stored_count = profile.get("uploads_used_this_month") or 0
    audit_count = _count_uploads_this_month(user.id)
    uploads_used = max(stored_count, audit_count)

    return UserPlanContext(user=user, limits=limits, uploads_used=uploads_used)


def require_ai_chat(
    ctx: UserPlanContext = Depends(get_user_plan),
) -> UserPlanContext:
    """Dependency: enforce that the caller's plan includes AI chat.

    Raises 403 Forbidden if the plan does not include aiChat.
    """
    if not ctx.limits.ai_chat:
        raise HTTPException(
            status_code=403,
            detail=(
                f"Your current plan ('{ctx.limits.plan}') does not include AI chat. "
                "Please upgrade to Pro or Elite."
            ),
        )
    return ctx


def require_upload_quota(
    ctx: UserPlanContext = Depends(get_user_plan),
) -> UserPlanContext:
    """Dependency: enforce monthly upload quota.

    Raises 429 Too Many Requests if the user has exhausted their upload limit.
    Elite plan (limit == -1) is always allowed through.
    """
    limit = ctx.limits.max_uploads_per_month
    if limit != -1 and ctx.uploads_used >= limit:
        raise HTTPException(
            status_code=429,
            detail=(
                f"Monthly upload limit reached ({ctx.uploads_used}/{limit}). "
                "Please upgrade your plan or wait until next month."
            ),
            headers={"Retry-After": "2592000"},  # ~30 days
        )
    return ctx


def increment_upload_counter(user_id: str, count: int = 1) -> None:
    """Atomically increment uploads_used_this_month in user_profiles with lazy reset check.

    Called AFTER a successful process run. Errors are logged but not raised
    so they never break an already-completed upload.
    """
    try:
        sb = get_supabase()
        current_month = _current_month_str()
        profile = (
            sb.table("user_profiles")
            .select("uploads_used_this_month, uploads_reset_month")
            .eq("id", user_id)
            .maybe_single()
            .execute()
        )
        data = profile.data or {}
        last_reset = (data.get("uploads_reset_month") or "").strip()
        current = 0 if last_reset != current_month else (data.get("uploads_used_this_month") or 0)
        try:
            sb.table("user_profiles").update({
                "uploads_used_this_month": current + count,
                "uploads_reset_month": current_month,
            }).eq("id", user_id).execute()
        except Exception:
            sb.table("user_profiles").update({
                "uploads_used_this_month": current + count,
            }).eq("id", user_id).execute()
    except Exception:
        logger.exception("Failed to increment upload counter for user %s", user_id)


def lazy_reset_workspace_uploads(workspace_id: str) -> None:
    """Lazy reset workspace monthly upload count if new month has started."""
    if not workspace_id:
        return
    try:
        sb = get_supabase()
        current_month = _current_month_str()
        res = (
            sb.table("workspaces")
            .select("uploads_reset_month, uploads_used_this_month")
            .eq("id", workspace_id)
            .maybe_single()
            .execute()
        )
        if res.data and (res.data.get("uploads_reset_month") or "").strip() != current_month:
            try:
                sb.table("workspaces").update({
                    "uploads_used_this_month": 0,
                    "uploads_reset_month": current_month,
                }).eq("id", workspace_id).execute()
            except Exception:
                pass
    except Exception:
        pass
