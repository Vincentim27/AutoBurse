import csv
import io
import os
import uuid
from typing import Optional
from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from google.genai.errors import APIError
from supabase import Client, create_client

from ai_extractor import extract_receipt_with_retry
from schemas import ReviewClaimRequest
from validator import (
    compute_sha256,
    normalize_merchant,
    run_accounting_validation
)

load_dotenv()

app = FastAPI(
    title = "AutoBurse AI Reimbursement API",
    description= (
        "Backend & Multimodal Vision-LLM Pipeline for automated "
        "expense reimbursement, anti-fraud checks, and accounting audit."
    ),
    version="1.0.0",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)

supabase: Client = create_client(
    os.environ["SUPABASE_URL"],
    os.environ["SUPABASE_SERVICE_ROLE_KEY"]
)

def _attach_signed_url(claim: dict) -> None:
    """Attach a 1-hour temporary signed URL for private receipt preview."""
    path = claim.get("receipt_storage_path")
    if path:
        signed = supabase.storage.from_("receipts").create_signed_url(path, 3600)
        claim["receipt_signed_url"] = signed.get("signedURL") or signed.get("signedUrl")


@app.post("/api/v1/receipts/analyze-and-create")
async def analyze_and_create_claim(
    user_id: str = Form(
        ..., description="User UUID from the profiles table"
    ),
    file: UploadFile = File(
        ..., description="Receipt image file (JPG, PNG, or WEBP)" 
    ),
):
    allowed_types = ["image/jpeg", "image/png", "image/webp"]
    if file.content_type not in allowed_types:
        raise HTTPException(
            status_code=400,
            detail="Invalid file format. Please upload JPG, PNG, or WEBP."
        )

    file_bytes = await file.read()
    image_hash = compute_sha256(file_bytes)

    # 1. Upload receipt image to supabase private storage bucket
    ext = (
        file.filename.split(".")[-1]
        if file.filename and "." in file.filename
        else "jpg"
    )
    storage_path = f"{user_id}/{uuid.uuid4()}.{ext}"

    supabase.storage.from_("receipts").upload(
        path=storage_path,
        file=file_bytes,
        file_options={"content-type": file.content_type}
    )

    # 2. Extract structured receipt data with Self-Correction Loop
    try:
        extracted, is_math_valid = extract_receipt_with_retry(
            file_bytes, file.content_type
        )
    except APIError:
        raise HTTPException(
            status_code=503,
            detail="Server is busy. Please try again later."
        )

    # 3. Run automated accounting & anti-fraud validation
    status, flags, category_id = run_accounting_validation(
        supabase=supabase,
        extracted=extracted,
        image_sha256=image_hash,
        is_math_valid=is_math_valid
    )

    # 4. Persist expense claim header in Supabase PostgreSQL
    claim_payload= {
        "user_id": user_id,
        "category_id": category_id,
        "receipt_storage_path": storage_path,
        "image_sha256": image_hash,
        "merchant_name": extracted.merchant_name,
        "merchant_normalized": normalize_merchant(extracted.merchant_name),
        "receipt_number": extracted.receipt_number,
        "transaction_date": extracted.transaction_date,
        "currency": extracted.currency,
        "subtotal_amount": extracted.subtotal_amount,
        "tax_amount": extracted.tax_amount,
        "service_charge_amount": extracted.service_charge_amount,
        "total_amount": extracted.total_amount,
        "ai_confidence_score": extracted.confidence_score,
        "ai_raw_json": extracted.model_dump(),
        "validation_flags": flags,
        "status": status,
    }

    claim_res = (
        supabase.table("expense_claims")
        .insert(claim_payload)
        .execute()
    )
    created_claim = claim_res.data[0]
    claim_id = created_claim["id"]

    # 5. Persist extracted line items
    if extracted.items:
        items_payload = [
            {
                "claim_id": claim_id,
                "item_name": item.item_name,
                "quantity": item.quantity,
                "unit_price": item.unit_price,
                "total_price": item.total_price,
            }
            for item in extracted.items
        ]
        supabase.table("expense_items").insert(items_payload).execute()

    # 6. Record initial audit trail entry
    supabase.table("audit_logs").insert(
        {
            "claim_id": claim_id,
            "actor_id": user_id,
            "action": "AI_CREATED",
            "new_values": {
                "status": status,
                "validation_flags": flags,
                "total_amount": extracted.total_amount,
            },
        }
    ).execute()

    _attach_signed_url(created_claim)

    return {
        "message": "Receipt processed successfully",
        "claim": created_claim,
        "items": [item.model_dump() for item in extracted.items],
    }


@app.get("/api/v1/claims")
def list_claims(
    status: Optional[str] = None, category_id: Optional[str] = None
):
    query = (
        supabase.table("expense_claims")
        .select(
            "*, expense_categories(coa_code, name), expense_items(*)"
        )
        .order("created_at", desc=True)
    )
    if status:
        query = query.eq("status", status)
    if category_id:
        query = query.eq("category_id", category_id)

    res = query.execute()
    claims = res.data

    # Attach temporary Signed URLs (valid for 1 hour) for receipt preview
    for claim in claims:
        _attach_signed_url(claim)

    return {"total": len(claims), "data": claims}


@app.patch("/api/v1/claims/{claim_id}/review")
def review_claim(claim_id: str, payload: ReviewClaimRequest):
    existing_res = (
        supabase.table("expense_claims")
        .select("*")
        .eq("id", claim_id)
        .limit(1)
        .execute()
    )
    if not existing_res.data:
        raise HTTPException(status_code=404, detail="Claim not found.")

    old_claim = existing_res.data[0]
    update_data = {
        "status": payload.status,
        "reviewer_id": payload.reviewer_id,
        "reviewer_notes": payload.reviewer_notes,
        "updated_at": "now()",
    }

    editable_fields = [
        "category_id",
        "merchant_name",
        "subtotal_amount",
        "tax_amount",
        "service_charge_amount",
        "total_amount",
    ]
    for field in editable_fields:
        val = getattr(payload, field)
        if val is not None:
            update_data[field] = val
            if field == "merchant_name":
                update_data["merchant_normalized"] = normalize_merchant(
                    val
                )

    if payload.transaction_date is not None:
        update_data["transaction_date"] = (
            payload.transaction_date.isoformat()
        )

    updated_res = (
        supabase.table("expense_claims")
        .update(update_data)
        .eq("id", claim_id)
        .execute()
    )

    # Record human review snapshot in audit_logs
    supabase.table("audit_logs").insert(
        {
            "claim_id": claim_id,
            "actor_id": payload.reviewer_id,
            "action": f"HUMAN_REVIEW_{payload.status.upper()}",
            "old_values": {
                k: old_claim.get(k)
                for k in update_data.keys()
                if k in old_claim
            },
            "new_values": update_data,
        }
    ).execute()

    return {
        "message": f"Claim successfully {payload.status}",
        "claim": updated_res.data[0],
    }


@app.get("/api/v1/claims/export/csv")
def export_approved_claims_csv():
    res = (
        supabase.table("expense_claims")
        .select("*, expense_categories(coa_code, name)")
        .in_("status", ["approved", "auto_approved"])
        .order("transaction_date", desc=False)
        .execute()
    )

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "Date",
            "COA Code",
            "Account Name",
            "Merchant",
            "Receipt No",
            "Currency",
            "Subtotal",
            "Tax",
            "Service Charge",
            "Total",
            "Status",
        ]
    )

    for row in res.data:
        cat = row.get("expense_categories") or {}
        writer.writerow(
            [
                row.get("transaction_date"),
                cat.get("coa_code", ""),
                cat.get("name", ""),
                row.get("merchant_name"),
                row.get("receipt_number") or "-",
                row.get("currency"),
                row.get("subtotal_amount"),
                row.get("tax_amount"),
                row.get("service_charge_amount"),
                row.get("total_amount"),
                row.get("status"),
            ]
        )

    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={
            "Content-Disposition": (
                "attachment; filename=autoburse_journal_export.csv"
            )
        },
    )