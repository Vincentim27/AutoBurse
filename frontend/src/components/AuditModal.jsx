import { useState } from "react";
import { X, CheckCircle2, XCircle, AlertTriangle, Loader2, ShieldAlert } from "lucide-react";
import { reviewClaim, COA_MAP } from "../services/api";

export default function AuditModal({ claim, reviewerId, isDemoMode, onClose, onReviewed }) {
  const [notes, setNotes] = useState(claim?.reviewer_notes || "");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!claim) return null;

  const formatMoney = (amount, currency = "IDR") =>
    new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency,
      maximumFractionDigits: currency === "IDR" ? 0 : 2,
    }).format(amount || 0);

  const handleDecision = async (status) => {
    if (!isDemoMode && !reviewerId.trim()) {
      setError("Please enter a User/Reviewer UUID in the top configuration bar first.");
      return;
    }

    setIsSubmitting(true);
    setError("");
    try {
      await reviewClaim({
        claimId: claim.id,
        reviewerId: reviewerId.trim(),
        status,
        reviewerNotes: notes,
        isDemoMode,
      });
      onReviewed(claim.id, status, notes);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const flags = claim.validation_flags || {};
  const activeFlags = [
    flags.is_duplicate && "Duplicate Receipt Detected (SHA-256 / Heuristic)",
    flags.math_mismatch && "Accounting Math Mismatch (Subtotal + Tax + Service ≠ Total)",
    flags.over_limit && `Exceeds COA ${claim.suggested_coa_code} Policy Limit`,
    flags.low_confidence && `Low AI Confidence Score (${Math.round((claim.confidence_score || 0) * 100)}%)`,
  ].filter(Boolean);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden shadow-2xl border border-slate-200 flex flex-col">
        {/* Top Bar */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
          <div>
            <span className="text-xs font-mono text-indigo-600 font-semibold">AUDIT WORKSPACE • {claim.id}</span>
            <h3 className="text-lg font-bold text-slate-900">{claim.merchant_name}</h3>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body: Side-by-Side Receipt & Audit Controls */}
        <div className="grid grid-cols-1 md:grid-cols-2 overflow-y-auto p-6 gap-6">
          {/* Left Panel: Receipt Image Evidence */}
          <div className="bg-slate-100 rounded-xl p-4 flex flex-col items-center justify-center border border-slate-200">
            {claim.receipt_signed_url ? (
              <img
                src={claim.receipt_signed_url}
                alt={claim.merchant_name}
                className="max-h-[420px] object-contain rounded-lg shadow-sm"
              />
            ) : (
              <p className="text-xs text-slate-500">Image preview unavailable</p>
            )}
          </div>

          {/* Right Panel: Audit Breakdown & Decision */}
          <div className="space-y-4">
            {activeFlags.length > 0 && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800">
                  <ShieldAlert className="w-4 h-4" /> Manual Review Required:
                </div>
                <ul className="list-disc list-inside text-xs text-amber-700 space-y-0.5">
                  {activeFlags.map((flag, i) => (
                    <li key={i}>{flag}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80 space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Transaction Date</span>
                <span className="font-semibold text-slate-900">{claim.transaction_date}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">COA Category</span>
                <span className="font-semibold text-indigo-600">
                  {claim.suggested_coa_code} — {COA_MAP[claim.suggested_coa_code]?.name}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Subtotal</span>
                <span className="font-medium text-slate-800">{formatMoney(claim.subtotal_amount, claim.currency)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Tax & Service</span>
                <span className="font-medium text-slate-800">
                  {formatMoney((claim.tax_amount || 0) + (claim.service_charge_amount || 0), claim.currency)}
                </span>
              </div>
              <div className="pt-2 border-t border-slate-200 flex justify-between text-sm">
                <span className="font-semibold text-slate-700">Grand Total</span>
                <span className="font-bold text-slate-900">{formatMoney(claim.total_amount, claim.currency)}</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Finance Reviewer Notes (Audit Trail)
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g., Approved with VP Sales sign-off for client dinner..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {error && (
              <div className="p-2.5 rounded-lg bg-rose-50 text-rose-700 text-xs flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                disabled={isSubmitting}
                onClick={() => handleDecision("rejected")}
                className="py-2.5 px-4 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
                Reject Claim
              </button>
              <button
                disabled={isSubmitting}
                onClick={() => handleDecision("approved")}
                className="py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
              >
                {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                Approve Claim
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}