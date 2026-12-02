"""Backend Supabase service-role client.

Uses the service-role key so it bypasses RLS for server-side writes.
The backend MUST still filter by workspace_id explicitly in every query
to enforce workspace isolation — never rely on RLS alone from the backend.
"""

import os
from functools import lru_cache
from supabase import create_client, Client

SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")


@lru_cache(maxsize=1)
def get_supabase() -> Client:
    """Return a cached Supabase service-role client.

    Raises RuntimeError if environment variables are not set,
    so callers can catch it and return a 503 gracefully.
    """
    if not SUPABASE_URL or not SUPABASE_SERVICE_ROLE_KEY:
        raise RuntimeError(
            "Supabase is not configured. "
            "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env"
        )
    return create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
