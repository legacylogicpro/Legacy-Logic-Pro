from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from models.schemas import BankReconciliationSchema, BRSItemSchema
from utils.auth import WorkspaceMember, get_workspace_member, require_role
from utils.supabase_client import get_supabase

router = APIRouter(prefix="/api/bank-reconciliation", tags=["bank-reconciliation"])

_WRITE_ROLES = ["firm_owner_admin", "senior_associate"]


def _get_db():
    try:
        return get_supabase()
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


def _attach_items(db, recs: list[dict]) -> list[dict]:
    """Attach brs_items rows to their reconciliation dicts."""
    if not recs:
        return recs
    rec_ids = [r["id"] for r in recs]
    items_res = (
        db.table("brs_items")
        .select("*")
        .in_("reconciliation_id", rec_ids)
        .execute()
    )
    items_by_rec: dict[str, list] = {}
    for item in (items_res.data or []):
        rid = item["reconciliation_id"]
        items_by_rec.setdefault(rid, []).append(item)

    for rec in recs:
        rec["items"] = items_by_rec.get(rec["id"], [])
    return recs


@router.get("", response_model=list[BankReconciliationSchema])
def get_bank_reconciliations(
    client_id: str = Query(...),
    bank_gl_code: Optional[str] = Query(None),
    member: WorkspaceMember = Depends(get_workspace_member),
) -> list[BankReconciliationSchema]:
    db = _get_db()
    query = (
        db.table("bank_reconciliations")
        .select("*")
        .eq("workspace_id", member.workspace_id)
        .eq("client_id", client_id)
    )
    if bank_gl_code:
        query = query.eq("bank_ledger_gl_code", bank_gl_code)
    res = query.order("as_of_date", desc=True).execute()

    recs = _attach_items(db, list(res.data or []))
    return [BankReconciliationSchema(**r) for r in recs]


@router.post("", response_model=BankReconciliationSchema)
def create_or_update_reconciliation(
    rec: BankReconciliationSchema,
    member: WorkspaceMember = Depends(require_role(_WRITE_ROLES)),
) -> BankReconciliationSchema:
    from datetime import datetime

    db = _get_db()
    rec_dict = rec.model_dump(exclude={"items"})

    # Force workspace_id to the authenticated user's verified workspace — ignore anything in the payload
    rec_dict["workspace_id"] = member.workspace_id

    existing_id = rec_dict.get("id")
    items_to_save = rec.items or []

    if existing_id:
        # Check it belongs to this workspace and isn't finalized
        check = (
            db.table("bank_reconciliations")
            .select("id, is_finalized, workspace_id")
            .eq("id", existing_id)
            .eq("workspace_id", member.workspace_id)
            .maybe_single()
            .execute()
        )
        if not check.data:
            raise HTTPException(status_code=404, detail="Bank reconciliation not found")
        if check.data.get("is_finalized"):
            raise HTTPException(status_code=400, detail="Cannot edit a finalized bank reconciliation.")

        rec_dict["updated_at"] = datetime.now().isoformat()
        # Remove None id — let Supabase handle it
        db.table("bank_reconciliations").update(rec_dict).eq("id", existing_id).execute()
        saved_id = existing_id
    else:
        rec_dict.pop("id", None)
        rec_dict["created_by"] = member.user_id
        rec_dict["created_at"] = datetime.now().isoformat()
        rec_dict["updated_at"] = datetime.now().isoformat()
        ins_res = db.table("bank_reconciliations").insert(rec_dict).execute()
        if not ins_res.data:
            raise HTTPException(status_code=500, detail="Failed to create bank reconciliation")
        saved_id = ins_res.data[0]["id"]

    # Replace items: delete old, insert new
    db.table("brs_items").delete().eq("reconciliation_id", saved_id).execute()

    saved_items = []
    for item in items_to_save:
        if isinstance(item, BRSItemSchema):
            item_d = item.model_dump()
        else:
            item_d = dict(item)
        item_d.pop("id", None)
        item_d["reconciliation_id"] = saved_id
        saved_items.append(item_d)

    if saved_items:
        db.table("brs_items").insert(saved_items).execute()

    # Re-fetch
    full_res = (
        db.table("bank_reconciliations")
        .select("*")
        .eq("id", saved_id)
        .single()
        .execute()
    )
    final_rec = dict(full_res.data)
    items_res = (
        db.table("brs_items")
        .select("*")
        .eq("reconciliation_id", saved_id)
        .execute()
    )
    final_rec["items"] = [BRSItemSchema(**i) for i in (items_res.data or [])]
    return BankReconciliationSchema(**final_rec)


@router.post("/items", response_model=BRSItemSchema)
def add_brs_item(
    item: BRSItemSchema,
    member: WorkspaceMember = Depends(require_role(_WRITE_ROLES)),
) -> BRSItemSchema:
    db = _get_db()

    if not item.reconciliation_id:
        raise HTTPException(status_code=400, detail="reconciliation_id is required")

    # Verify the reconciliation belongs to the caller's workspace
    check = (
        db.table("bank_reconciliations")
        .select("id, workspace_id, is_finalized")
        .eq("id", item.reconciliation_id)
        .eq("workspace_id", member.workspace_id)
        .maybe_single()
        .execute()
    )
    if not check.data:
        raise HTTPException(status_code=404, detail="Bank reconciliation not found in your workspace")
    if check.data.get("is_finalized"):
        raise HTTPException(status_code=400, detail="Cannot add items to a finalized reconciliation")

    item_dict = item.model_dump()
    item_dict.pop("id", None)
    res = db.table("brs_items").insert(item_dict).execute()
    if not res.data:
        raise HTTPException(status_code=500, detail="Failed to insert BRS item")
    return BRSItemSchema(**res.data[0])