import os
from typing import Optional
import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from utils.auth import get_current_user
from utils.plan_limits import UserPlanContext, require_ai_chat

# Added prefix="/api" to match frontend route
router = APIRouter(prefix="/api", tags=["chat"])


class ChatRequest(BaseModel):
    question: str
    context: list[dict]
    client_name: Optional[str] = ""


class ChatResponse(BaseModel):
    answer: str
    tokens_used: int


@router.post("/chat", response_model=ChatResponse)
async def chat(req: ChatRequest, ctx: UserPlanContext = Depends(require_ai_chat)):
    api_key = os.getenv("GROQ_API_KEY", "")
    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="AI chat not configured. Add GROQ_API_KEY to backend/.env",
        )

    entries_text = ""
    for e in req.context[:150]:
        entries_text += (
            f"Date:{e.get('date', '')} "
            f"Voucher:{e.get('voucher_no', '')} "
            f"Ledger:{e.get('ledger_head', '')} "
            f"Dr:{e.get('debit', 0)} "
            f"Cr:{e.get('credit', 0)} "
            f"Type:{e.get('voucher_type', '')} "
            f"Anomaly:{e.get('is_anomaly', False)}\n"
        )

    system_prompt = f"""You are an expert CA assistant for Indian Chartered Accountants.
You have accounting data for client: {req.client_name}
Answer questions concisely in plain English.
Use Indian number format (lakhs, crores) — e.g. Rs 5.2 lakhs not Rs 520000.
If data is insufficient to answer, say so clearly.
Data:
{entries_text if entries_text else "No entries provided."}"""

    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    # Updated from deprecated llama model to recommended Groq production model
                    "model": "openai/gpt-oss-120b",
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": req.question},
                    ],
                    "max_tokens": 500,
                    "temperature": 0.3,
                },
            )
            if resp.status_code != 200:
                raise HTTPException(
                    status_code=502,
                    detail=f"Groq API error: {resp.text}",
                )
            data = resp.json()
            return ChatResponse(
                answer=data["choices"][0]["message"]["content"],
                tokens_used=data["usage"]["total_tokens"],
            )
    except httpx.TimeoutException:
        raise HTTPException(status_code=504, detail="AI response timed out. Try again.")
    except httpx.RequestError as e:
        raise HTTPException(status_code=502, detail=f"Network error: {str(e)}")
