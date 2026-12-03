// If calling from vercel become raltive path '', but in local still use localhost:8000
const API_BASE_URL =
  import.meta.env.VITE_API_URL ??
  (import.meta.env.DEV ? "http://127.0.0.1:8000/api/v1" : "/api/v1");

export const COA_MAP = {
  "6101": { name: "Meals & Client Entertainment", limit: 250000 },
  "6102": { name: "Transportation & Fuel", limit: 300000 },
  "6103": { name: "Office Supplies & Printing", limit: 500000 },
  "6104": { name: "Software & Cloud Subscriptions", limit: 1500000 },
  "6105": { name: "Travel & Accommodation", limit: 2500000 },
};

export const INITIAL_DEMO_CLAIMS = [
  {
    id: "clm-9821-a4f1",
    merchant_name: "Starbucks Reserve Dewata",
    receipt_number: "INV-20261129-884",
    transaction_date: "2026-11-29",
    currency: "IDR",
    suggested_coa_code: "6101",
    subtotal_amount: 145000,
    tax_amount: 14500,
    service_charge_amount: 7250,
    total_amount: 166750,
    confidence_score: 0.98,
    status: "auto_approved",
    validation_flags: {
      is_duplicate: false,
      math_mismatch: false,
      over_limit: false,
      low_confidence: false,
    },
    receipt_signed_url: "https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=600&q=80",
    items: [
      { item_name: "Iced Caramel Macchiato Venti", quantity: 2, unit_price: 65000, total_price: 130000 },
      { item_name: "Butter Croissant", quantity: 1, unit_price: 15000, total_price: 15000 },
    ],
  },
  {
    id: "clm-9822-b7c2",
    merchant_name: "Grand Hyatt Jakarta - Dining",
    receipt_number: "GHJ-99201",
    transaction_date: "2026-11-28",
    currency: "IDR",
    suggested_coa_code: "6101",
    subtotal_amount: 780000,
    tax_amount: 78000,
    service_charge_amount: 39000,
    total_amount: 897000,
    confidence_score: 0.94,
    status: "flagged_review",
    validation_flags: {
      is_duplicate: false,
      math_mismatch: false,
      over_limit: true,
      low_confidence: false,
    },
    receipt_signed_url: "https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?auto=format&fit=crop&w=600&q=80",
    items: [
      { item_name: "Client Dinner Buffet Package", quantity: 2, unit_price: 390000, total_price: 780000 },
    ],
  },
  {
    id: "clm-9823-c9d3",
    merchant_name: "Bluebird Group Executive",
    receipt_number: "BB-774120",
    transaction_date: "2026-11-27",
    currency: "IDR",
    subtotal_amount: 210000,
    tax_amount: 0,
    service_charge_amount: 0,
    total_amount: 225000,
    suggested_coa_code: "6102",
    confidence_score: 0.79,
    status: "flagged_review",
    validation_flags: {
      is_duplicate: false,
      math_mismatch: true,
      over_limit: false,
      low_confidence: true,
    },
    receipt_signed_url: "https://images.unsplash.com/photo-1554224154-26032ffc0d07?auto=format&fit=crop&w=600&q=80",
    items: [
      { item_name: "Airport Transfer CGK - SCBD", quantity: 1, unit_price: 210000, total_price: 210000 },
    ],
  },
];

export async function fetchClaims(isDemoMode, demoClaims) {
  if (isDemoMode) return demoClaims;

  const res = await fetch(`${API_BASE_URL}/claims`);
  if (!res.ok) throw new Error("Failed to fetch claims from the server.");
  const payload = await res.json();
  const list = Array.isArray(payload) ? payload : payload.data || [];
  return list.map((item) => normalizeClaimRecord(item));
}

export async function uploadAndAnalyzeReceipt({ file, userId, isDemoMode, previewUrl }) {
  if (isDemoMode) {
    await new Promise((r) => setTimeout(r, 1400));
    const newClaim = {
      id: `clm-${Math.floor(1000 + Math.random() * 9000)}-demo`,
      merchant_name: "ODD Coffee & Salt Bread",
      receipt_number: '210C26112800000087',
      transaction_date: '2026-11-28',
      currency: "IDR",
      suggested_coa_code: "6101",
      subtotal_amount: 30000,
      tax_amount: 0,
      service_charge_amount: 0,
      total_amount: 30000,
      confidence_score: 0.97,
      status: "auto_approved",
      validation_flags: {
        is_duplicate: false,
        math_mismatch: false,
        over_limit: false,
        low_confidence: false,
      },
      receipt_signed_url: previewUrl,
      items: [
        { item_name: "ODD Coffee & Salt Bread", quantity: 1, unit_price: 30000, total_price: 30000 },
      ],
    };
    return { claim: newClaim };
  }

  const formData = new FormData();
  formData.append("user_id", userId);
  formData.append("file", file);

  const res = await fetch(`${API_BASE_URL}/receipts/analyze-and-create`, {
    method: "POST",
    body: formData,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to process AI receipt extraction.");
  }
  const data = await res.json();
  return {
    ...data,
    claim: normalizeClaimRecord(data.claim || data, data.items || [], previewUrl),
  };
}

export async function reviewClaim({ claimId, reviewerId, status, reviewerNotes, isDemoMode }) {
  if (isDemoMode) {
    await new Promise((r) => setTimeout(r, 600));
    return { id: claimId, status, reviewer_notes: reviewerNotes };
  }

  const res = await fetch(`${API_BASE_URL}/claims/${claimId}/review`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      reviewer_id: reviewerId,
      status,
      reviewer_notes: reviewerNotes || undefined,
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to update claim review status.");
  }
  return await res.json();
}

export function getCsvExportUrl() {
  return `${API_BASE_URL}/claims/export/csv`;
}

function normalizeClaimRecord(raw, fallbackItems = [], fallbackSignedUrl = null) {
  return {
    ...raw,
    confidence_score: raw.confidence_score ?? raw.ai_confidence_score ?? 0,
    suggested_coa_code:
      raw.suggested_coa_code ||
      raw.expense_categories?.coa_code ||
      raw.ai_raw_json?.suggested_coa_code ||
      "6101",
    items: raw.items || raw.expense_items || fallbackItems,
    receipt_signed_url: raw.receipt_signed_url || fallbackSignedUrl,
  };
}