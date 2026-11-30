from datetime import date
from typing import List, Optional
from pydantic import BaseModel, Field

class ExtractedItem(BaseModel):
    item_name: str = Field(..., description="Name of the purchased item or service")
    quantity: float = Field(default=1.0, description="Quantity of the item")
    unit_price: float = Field(..., description="Unit price before tax")
    total_price: float = Field(..., description="Total line-item price")

class ReceiptExtractionSchema(BaseModel):
    merchant_name: str = Field(..., description="Name of the merchant, store, or vendor")
    receipt_number: Optional[str] = Field(None, description="Invoice or receipt number if visible")
    transaction_date: str = Field(..., description="Transaction date in YYYY-MM-DD format")
    currency: str = Field(default="USD", description="3-letter ISO currency code (e.g., USD, IDR, SGD)")
    suggested_coa_code: str = Field(
        ...,
        description=(
            "Best matching Chart of Accounts (COA) code: "
            "6101 (Meals), 6102 (Transport/Fuel), "
            "6103 (Office Supplies), 6104 (Software/Cloud), "
            "6105 (Travel & Accommodation)"
        ),
    )
    subtotal_amount: float = Field(..., description="Subtotal / taxable amount before tax & service")
    tax_amount: float = Field(default=0.0, description="Total tax amount (VAT / Sales Tax / PB1)")
    service_charge_amount: float = Field(default=0.0, description="Service charge or tip if applicable")
    total_amount: float = Field(..., description="Final grand total paid on the receipt")
    confidence_score: float = Field(..., ge=0.0, le=1.0, description="Extraction confidence score from 0.0 to 1.0")
    items: List[ExtractedItem] = Field(default_factory=list, description="Itemized breakdown from the receipt")

class ReviewClaimRequest(BaseModel):
    reviewer_id: str
    status: str = Field(..., pattern="^(approved|rejected)$")
    category_id: Optional[str] = None
    merchant_name: Optional[str] = None
    transaction_date: Optional[date] = None
    subtotal_amount: Optional[float] = None
    tax_amount: Optional[float] = None
    service_charge_amount: Optional[float] = None
    total_amount: Optional[float] = None
    reviewer_notes: Optional[str] = None