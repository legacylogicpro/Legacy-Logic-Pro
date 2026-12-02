"""Fixed Assets router — Supabase-backed persistence, workspace-scoped."""

from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from utils.auth import WorkspaceMember, get_workspace_member, require_role
from utils.supabase_client import get_supabase

router = APIRouter(prefix="/api/depreciation", tags=["depreciation"])

_WRITE_ROLES = ["firm_owner_admin", "senior_associate"]


class AssetPayload(BaseModel):
    id: Optional[str] = None
    workspace_id: Optional[str] = None
    client_id: str
    asset_name: str
    asset_category: str
    purchase_date: str
    purchase_value: float
    block_rate: float = 15.0
    accumulated_depreciation: float = 0.0


def _get_db():
    try:
        return get_supabase()
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.post("/assets")
def handle_assets(
    req: dict,
    member: WorkspaceMember = Depends(get_workspace_member),
) -> dict:
    """Add or list assets for a client, scoped to the authenticated workspace."""
    client_id = req.get("client_id")
    if not client_id:
        raise HTTPException(status_code=400, detail="client_id is required")

    # Enforce write-role for add action
    action = req.get("action", "list")

    if action == "add":
        if member.role not in _WRITE_ROLES:
            raise HTTPException(
                status_code=403,
                detail=f"Role '{member.role}' cannot add fixed assets. Required: {_WRITE_ROLES}",
            )

        asset_data = req.get("asset")
        if not asset_data or not asset_data.get("asset_name"):
            raise HTTPException(status_code=400, detail="Asset data with asset_name is required")

        db = _get_db()
        new_asset = {
            # workspace_id from verified auth — ignore payload value
            "workspace_id": member.workspace_id,
            "client_id": client_id,
            "asset_name": asset_data.get("asset_name"),
            "asset_category": asset_data.get("asset_category", "Plant & Machinery"),
            "purchase_date": asset_data.get("purchase_date"),
            "purchase_value": float(asset_data.get("purchase_value") or 0.0),
            "block_rate": float(asset_data.get("block_rate") or 15.0),
            "accumulated_depreciation": float(asset_data.get("accumulated_depreciation") or 0.0),
        }
        res = db.table("fixed_assets").insert(new_asset).execute()
        if not res.data:
            raise HTTPException(status_code=500, detail="Failed to insert fixed asset")

        saved = res.data[0]

        # Return all assets for this client in this workspace
        all_res = (
            db.table("fixed_assets")
            .select("*")
            .eq("workspace_id", member.workspace_id)
            .eq("client_id", client_id)
            .order("created_at")
            .execute()
        )
        return {"status": "success", "asset": saved, "assets": all_res.data or []}

    # Default: list
    db = _get_db()
    res = (
        db.table("fixed_assets")
        .select("*")
        .eq("workspace_id", member.workspace_id)
        .eq("client_id", client_id)
        .order("created_at")
        .execute()
    )
    return {"status": "success", "assets": res.data or []}
