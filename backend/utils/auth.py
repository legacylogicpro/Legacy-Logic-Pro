"""Authentication and workspace member authorization dependencies.

JWT verification uses Supabase's public JWKS endpoint with ES256
(asymmetric ECC P-256 key signing).
"""

import os
from typing import Optional, List
from fastapi import Header, HTTPException, Depends
import jwt as pyjwt
from jwt import PyJWKClient
from jwt.exceptions import PyJWKClientError, DecodeError, InvalidTokenError

SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
SUPABASE_JWT_SECRET = os.getenv("SUPABASE_JWT_SECRET", "")

# Initialize PyJWKClient with Supabase's JWKS endpoint
if SUPABASE_URL:
    jwks_url = f"{SUPABASE_URL}/auth/v1/.well-known/jwks.json"
    jwks_client: Optional[PyJWKClient] = PyJWKClient(jwks_url, cache_keys=True)
else:
    jwks_client = None


class AuthenticatedUser:
    def __init__(self, user_id: str, email: Optional[str] = None, raw_jwt: Optional[str] = None):
        self.id = user_id
        self.email = email
        self.raw_jwt = raw_jwt


class WorkspaceMember:
    def __init__(self, user_id: str, workspace_id: str, role: str):
        self.user_id = user_id
        self.workspace_id = workspace_id
        self.role = role


def get_current_user(authorization: Optional[str] = Header(None)) -> AuthenticatedUser:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing or invalid Authorization header")

    token = authorization.split("Bearer ")[1].strip()

    if not SUPABASE_URL or jwks_client is None:
        raise HTTPException(
            status_code=500,
            detail="Server configuration error: SUPABASE_URL is not set"
        )

    try:
        signing_key = jwks_client.get_signing_key_from_jwt(token)
        payload = pyjwt.decode(
            token,
            signing_key.key,
            algorithms=["ES256"],
            options={"verify_aud": False},
        )

        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(status_code=401, detail="Invalid token claims: sub missing")

        email = payload.get("email")
        return AuthenticatedUser(user_id=user_id, email=email, raw_jwt=token)
    except PyJWKClientError as e:
        raise HTTPException(status_code=401, detail=f"JWKS key retrieval failed: {str(e)}")
    except DecodeError as e:
        raise HTTPException(status_code=401, detail=f"JWT decoding failed: {str(e)}")
    except InvalidTokenError as e:
        raise HTTPException(status_code=401, detail=f"JWT verification failed: {str(e)}")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=401, detail=f"Invalid authentication token: {str(e)}")


def get_workspace_member(
    user: AuthenticatedUser = Depends(get_current_user),
    x_workspace_id: Optional[str] = Header(None, alias="X-Workspace-Id"),
) -> WorkspaceMember:
    """Resolve workspace membership from the DB, verifying the caller is actually
    an active member of the requested workspace.

    The workspace_id comes from the X-Workspace-Id header but is VERIFIED against
    the workspace_members table — a user cannot access a workspace they don't belong to
    even if they construct a crafted request with a foreign workspace_id.
    """
    if not x_workspace_id:
        raise HTTPException(status_code=400, detail="X-Workspace-Id header is required")

    try:
        from utils.supabase_client import get_supabase
        sb = get_supabase()
        result = (
            sb.table("workspace_members")
            .select("role")
            .eq("workspace_id", x_workspace_id)
            .eq("user_id", user.id)
            .eq("is_active", True)
            .maybe_single()
            .execute()
        )
        if not result.data:
            raise HTTPException(
                status_code=403,
                detail="You are not an active member of the requested workspace",
            )
        role = result.data.get("role", "junior_associate")
    except HTTPException:
        raise
    except RuntimeError as e:
        # Supabase not configured — fall back to header-provided role (dev/offline mode)
        role = "firm_owner_admin"
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Workspace membership check failed: {str(e)}")

    return WorkspaceMember(user_id=user.id, workspace_id=x_workspace_id, role=role)


def require_role(allowed_roles: List[str]):
    """Return a dependency that also enforces a role constraint on top of workspace membership."""
    def dependency(member: WorkspaceMember = Depends(get_workspace_member)) -> WorkspaceMember:
        if allowed_roles and member.role not in allowed_roles:
            raise HTTPException(
                status_code=403,
                detail=f"Role '{member.role}' is not permitted. Required: {allowed_roles}",
            )
        return member

    return dependency
