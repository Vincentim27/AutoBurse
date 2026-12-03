import os
import time
from typing import Tuple
from dotenv import load_dotenv
from google import genai
from google.genai import types
from google.genai.errors import ServerError
from schemas import ReceiptExtractionSchema

load_dotenv()

client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])

BASE_SYSTEM_PROMPT = """
You are a Senior Accounting AI Auditor. Extract structured financial data from the provided receipt image with strict precision.

Rules:
1. Clearly separate subtotal_amount (pre-tax), tax_amount (VAT/Sales Tax), service_charge_amount, and total_amount.
2. Ensure accounting equation consistency: subtotal_amount + tax_amount + service_charge_amount = total_amount.
3. Normalize any date format (e.g., 28/11/26 or Nov 28, 2026) to YYYY-MM-DD.
4. If the receipt text is blurry, faded, or ambiguous, lower the confidence_score below 0.80.
5. Map the expense to one of the following Chart of Accounts (COA) codes:
    - 6101: Meals & Client Entertainment
    - 6102: Transportation & Fuel
    - 6103: Office Supplies & Printing
    - 6104: Software & Cloud Subscriptions
    - 6105: Travel & Accommodation
"""

def _check_math_consistency(data: ReceiptExtractionSchema, tolerance: float | None = None):
    if tolerance is None:
        tolerance = 5.0 if data.currency.upper() in {"IDR", "JPY", "KRW", "VND"} else 0.02

    calculated_total = data.subtotal_amount + data.tax_amount + data.service_charge_amount

    diff = abs(calculated_total - data.total_amount)

    if diff > tolerance:
        return False, (
            f"Math mismatch: subtotal ({data.subtotal_amount}) + "
            f"tax ({data.tax_amount}) + service "
            f"({data.service_charge_amount}) = {calculated_total}, "
            f"but total_amount = {data.total_amount}."
        )
    return True, ""

def _generate_with_backoff(
    image_bytes: bytes, mime_type: str, prompt: str, api_retries: int = 3
):
    for attempt in range(api_retries):
        try:
            return client.models.generate_content(
                model="gemini-3.5-flash-lite",
                contents=[
                    types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
                    prompt,
                ],
                config=types.GenerateContentConfig(
                    system_instruction=BASE_SYSTEM_PROMPT,
                    response_mime_type="application/json",
                    response_schema=ReceiptExtractionSchema,
                    thinking_config=types.ThinkingConfig(thinking_budget=0),
                    temperature=0.1,
                ),
            )
        except ServerError as e:
            if attempt < api_retries - 1:
                time.sleep(2 ** attempt)  
                continue
            raise e

def extract_receipt_with_retry(image_bytes: bytes, mime_type: str, max_retries: int = 2) -> Tuple[ReceiptExtractionSchema, bool]:
    """
    Extracts structured receipt data with a self-correction retry loop (up to max_retries)
    whenever an accounting math mismatch occurs.
    Returns: (parsed_schema, is_math_valid)
    """

    prompt = "Extract all financial components and line items from this receipt."

    last_parsed: ReceiptExtractionSchema | None = None

    for _ in range(max_retries + 1):
        response = _generate_with_backoff(image_bytes, mime_type, prompt)

        parsed = ReceiptExtractionSchema.model_validate_json(response.text)
        last_parsed = parsed

        is_valid, error_msg = _check_math_consistency(parsed)
        if is_valid:
            return parsed, True

        prompt = (
            f"Previous extraction failed accounting validation: "
            f"{error_msg} Re-inspect the subtotal, tax, service charge, "
            f"or discounts on the receipt and fix the calculation."
        )

    return last_parsed, False