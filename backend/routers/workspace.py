"""Workspace and Member Management Router — admin endpoints."""

from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr
from utils.auth import WorkspaceMember, get_workspace_member, require_role
from utils.supabase_client import get_supabase

router = APIRouter(prefix="/api/workspace", tags=["workspace"])

_ADMIN_ROLES = ["firm_owner_admin"]


def _get_db():
    try:
        return get_supabase()
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


class AddMemberRequest(BaseModel):
    email: EmailStr
    full_name: Optional[str] = None
    role: str = "junior_associate"  # "firm_owner_admin" | "senior_associate" | "junior_associate"


class AddMemberResponse(BaseModel):
    user_id: str
    email: str
    temporary_password: str
    role: str
    message: str


class UpdateMemberRequest(BaseModel):
    role: Optional[str] = None
    is_active: Optional[bool] = None


@router.get("/members")
def list_workspace_members(
    member: WorkspaceMember = Depends(get_workspace_member),
) -> list[dict]:
    """List active members for the caller's workspace."""
    db = _get_db()
    try:
        res = (
            db.table("workspace_members")
            .select("id, workspace_id, user_id, role, is_active, joined_at, invited_at, invited_by")
            .eq("workspace_id", member.workspace_id)
            .order("joined_at", desc=False)
            .execute()
        )
        members_data = res.data or []

        # Enrich with auth user details if possible
        for m in members_data:
            uid = m.get("user_id")
            if uid:
                try:
                    user_resp = db.auth.admin.get_user_by_id(uid)
                    if user_resp and user_resp.user:
                        u = user_resp.user
                        m["email"] = u.email
                        meta = u.user_metadata or {}
                        m["full_name"] = meta.get("full_name") or u.email.split("@")[0]
                except Exception:
                    pass
        return members_data
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Failed to query workspace members: {str(e)}")


@router.post("/members", response_model=AddMemberResponse)
def add_workspace_member(
    payload: AddMemberRequest,
    member: WorkspaceMember = Depends(require_role(_ADMIN_ROLES)),
) -> AddMemberResponse:
    """Admin endpoint to create a new member via Supabase Auth Admin API and add to workspace."""
    import secrets
    import string

    db = _get_db()
    workspace_id = member.workspace_id

    # 1. Check workspace seat limit
    try:
        ws_res = (
            db.table("workspaces")
            .select("seat_limit, name")
            .eq("id", workspace_id)
            .single()
            .execute()
        )
        ws_data = ws_res.data or {}
        seat_limit = ws_data.get("seat_limit")  # NULL = unlimited
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Failed to verify workspace seat limit: {str(e)}")

    if seat_limit is not None:
        active_count_res = (
            db.table("workspace_members")
            .select("id", count="exact")
            .eq("workspace_id", workspace_id)
            .eq("is_active", True)
            .execute()
        )
        active_count = active_count_res.count if active_count_res.count is not None else len(active_count_res.data or [])
        if active_count >= seat_limit:
            raise HTTPException(
                status_code=400,
                detail=f"Seat limit reached ({active_count}/{seat_limit}). Upgrade your plan to add more members.",
            )

    # 2. Generate a secure temporary password
    alphabet = string.ascii_letters + string.digits + "!@#$%^&*"
    temporary_password = f"Llp!{secrets.token_urlsafe(8)}9"

    # 3. Create user via Supabase Auth Admin API
    try:
        user_attributes = {
            "email": payload.email,
            "password": temporary_password,
            "email_confirm": True,
            "user_metadata": {
                "full_name": payload.full_name or payload.email.split("@")[0],
                "workspace_id": workspace_id,
            },
        }
        create_res = db.auth.admin.create_user(user_attributes)
        new_user = create_res.user
        if not new_user or not getattr(new_user, "id", None):
            raise RuntimeError("Auth user creation did not return a user object")
        user_id = new_user.id
    except Exception as e:
        err_msg = str(e)
        if "already registered" in err_msg.lower() or "unique" in err_msg.lower():
            raise HTTPException(status_code=400, detail="A user with this email already exists.")
        raise HTTPException(status_code=500, detail=f"Failed to create user account: {err_msg}")

    # 4. Insert into workspace_members
    try:
        mem_data = {
            "workspace_id": workspace_id,
            "user_id": user_id,
            "role": payload.role,
            "is_active": True,
            "invited_by": member.user_id,
        }
        ins_res = db.table("workspace_members").insert(mem_data).execute()
        if not ins_res.data:
            raise RuntimeError("Database did not return inserted member")
    except Exception as e:
        # Cleanup auth user if membership insert fails
        try:
            db.auth.admin.delete_user(user_id)
        except Exception:
            pass
        raise HTTPException(status_code=500, detail=f"Failed to assign user to workspace: {str(e)}")

    return AddMemberResponse(
        user_id=user_id,
        email=payload.email,
        temporary_password=temporary_password,
        role=payload.role,
        message="Member created and added to workspace successfully.",
    )


@router.patch("/members/{user_id}")
def update_workspace_member(
    user_id: str,
    payload: UpdateMemberRequest,
    member: WorkspaceMember = Depends(require_role(_ADMIN_ROLES)),
) -> dict:
    """Admin endpoint to change member role or active status. Cannot demote/deactivate last owner."""
    db = _get_db()
    workspace_id = member.workspace_id

    # Find the target member
    target_res = (
        db.table("workspace_members")
        .select("id, role, is_active")
        .eq("workspace_id", workspace_id)
        .eq("user_id", user_id)
        .maybe_single()
        .execute()
    )
    if not target_res.data:
        raise HTTPException(status_code=404, detail="Workspace member not found")

    target = target_res.data
    is_demoting_or_deactivating = (
        (payload.role is not None and payload.role != "firm_owner_admin" and target.get("role") == "firm_owner_admin")
        or (payload.is_active is False and target.get("role") == "firm_owner_admin")
    )

    if is_demoting_or_deactivating:
        # Check active owners count
        owners_res = (
            db.table("workspace_members")
            .select("id")
            .eq("workspace_id", workspace_id)
            .eq("role", "firm_owner_admin")
            .eq("is_active", True)
            .execute()
        )
        owners = owners_res.data or []
        if len(owners) <= 1:
            raise HTTPException(
                status_code=400,
                detail="Cannot demote or deactivate the last firm owner admin in the workspace.",
            )

    updates = {}
    if payload.role is not None:
        updates["role"] = payload.role
    if payload.is_active is not None:
        updates["is_active"] = payload.is_active

    if updates:
        db.table("workspace_members").update(updates).eq("workspace_id", workspace_id).eq("user_id", user_id).execute()

    return {"status": "success", "message": "Member updated successfully"}
