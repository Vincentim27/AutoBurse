import hashlib
import re
from typing import Any, Dict, Tuple
from supabase import Client
from schemas import ReceiptExtractionSchema
import httpx
from functools import lru_cache

# Approximate FX rates to IDR for policy limit checks on foreign receipts
FALLBACK_FX_TO_IDR = {
    "IDR": 1.0,
    "USD": 18300.0,
    "SGD": 13500.0,
    "EUR": 19500.0,
}

@lru_cache(maxsize=256)
def get_fx_rate_to_idr(currency: str, tx_date: str) -> float:
    code = currency.upper()
    if code == "IDR":
        return 1.0
    
    try:
        # Fetch historical FX rate matching receipt transaction_date
        url = f"https://api.frankfurter.app/{tx_date}"
        res = httpx.get(
            url, params={"from": code, "to": "IDR"}, timeout=3.0
        )
        res.raise_for_status()
        return float(res.json()["rates"]["IDR"])
    except Exception:
        # Safe fallback so receipt upload never crashes if API fails 
        return FALLBACK_FX_TO_IDR.get(code, 18300.0)

def compute_sha256(file_bytes: bytes) -> str:
    return hashlib.sha256(file_bytes).hexdigest()

def normalize_merchant(name: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9\s]", "", name.lower())
    return " ".join(cleaned.split())

def run_accounting_validation(
    supabase: Client,
    extracted: ReceiptExtractionSchema,
    image_sha256: str,
    is_math_valid: bool
) -> Tuple[str, Dict[str, Any], str | None]:
    """
    Runs automated accounting & fraud checks:
    1. Exact file hash (SHA-256) & heuristic duplicate detection
    2. Accounting math consistency check
    3. COA category policy limit check
    Returns: (claim_status, validation_flags, category_id)
    """

    merchant_norm = normalize_merchant(extracted.merchant_name)

    # 1A. Exact image hash duplicate check
    dup_hash = (
        supabase.table("expense_claims")
        .select("id")
        .eq("image_sha256", image_sha256)
        .limit(1)
        .execute()
    )

    # 1B. Heuristic duplicate check (same merchant + date + total)
    dup_heuristic = (
        supabase.table("expense_claims")
        .select("id")
        .eq("merchant_normalized", merchant_norm)
        .eq("transaction_date", extracted.transaction_date)
        .eq("total_amount", extracted.total_amount)
        .limit(1)
        .execute()
    )

    is_duplicate = (
        len(dup_hash.data) > 0 or len(dup_heuristic.data) > 0
    )

    # 2. Fetch COA category & spending policy limit
    cat_res = (
        supabase.table("expense_categories")
        .select("id, max_limit_idr")
        .eq("coa_code", extracted.suggested_coa_code)
        .limit(1)
        .execute()
    )

    category_id = None
    over_limit = False
    if cat_res.data:
        category_id = cat_res.data[0]["id"]
        max_limit_idr = float(cat_res.data[0]["max_limit_idr"])
        fx_rate = get_fx_rate_to_idr(extracted.currency, extracted.transaction_date)
        amount_in_idr = extracted.total_amount * fx_rate
        if amount_in_idr > max_limit_idr:
            over_limit = True

    low_confidence = extracted.confidence_score < 0.85
    math_mismatch = not is_math_valid

    flags = {
        "is_duplicate": is_duplicate,
        "math_mismatch": math_mismatch,
        "over_limit": over_limit,
        "low_confidence": low_confidence,
    }

    # Route claim to auto-approval or Human-in-the-Loop (HITL) queue
    if is_duplicate or math_mismatch or over_limit or low_confidence:
        status = "flagged_review"
    else:
        status = "auto_approved"

    return status, flags, category_id