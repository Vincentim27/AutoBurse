import { useState, useRef } from "react";
import {
  UploadCloud,
  Camera,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Loader2,
  ShieldCheck,
  Calculator,
} from "lucide-react";
import { uploadAndAnalyzeReceipt, COA_MAP } from "../services/api";

export default function ReceiptUploader({ userId, isDemoMode, onClaimCreated }) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  const handleFileSelect = (file) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Please upload a valid receipt image file (JPG, PNG, or WEBP).");
      return;
    }
    setError("");
    setResult(null);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.[0]) {
      handleFileSelect(e.dataTransfer.files[0]);
    }
  };

  const handleAnalyze = async () => {
    if (!selectedFile) return;
    if (!isDemoMode && !userId.trim()) {
      setError("Please enter a Supabase User UUID in the top configuration bar.");
      return;
    }

    setIsAnalyzing(true);
    setError("");
    try {
      const response = await uploadAndAnalyzeReceipt({
        file: selectedFile,
        userId: userId.trim(),
        isDemoMode,
        previewUrl,
      });
      const createdClaim = response.claim || response;
      setResult(createdClaim);
      onClaimCreated(createdClaim);
    } catch (err) {
      setError(err.message);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const formatMoney = (amount, currency = "IDR") => {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency,
      maximumFractionDigits: currency === "IDR" ? 0 : 2,
    }).format(amount || 0);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left Column: Upload & Receipt Preview */}
      <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Upload Receipt Image</h2>
              <p className="text-xs text-slate-500">Gemini 3.8 flash Vision-LLM Extraction</p>
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700">
              <Sparkles className="w-3.5 h-3.5" /> AI OCR Ready
            </span>
          </div>

          {/*
            FIX: both hidden inputs now live OUTSIDE the clickable dropzone.
            Before, clicking the camera input bubbled up to the dropzone's
            onClick, which then opened the normal file picker on top of it.
          */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              handleFileSelect(e.target.files?.[0]);
              e.target.value = "";
            }}
          />

          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              handleFileSelect(e.target.files?.[0]);
              e.target.value = "";
            }}
          />

          {/* Dropzone (click = file picker, drag & drop supported) */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`relative border-2 border-dashed rounded-xl transition-all cursor-pointer overflow-hidden flex flex-col items-center justify-center min-h-[250px] ${
              isDragging
                ? "border-indigo-500 bg-indigo-50/40"
                : "border-slate-300 hover:border-indigo-400 bg-slate-50/60"
            }`}
          >
            {previewUrl ? (
              <div className="relative w-full h-full flex flex-col items-center p-4">
                <img
                  src={previewUrl}
                  alt="Receipt preview"
                  className="max-h-56 object-contain rounded-lg shadow-sm border border-slate-200"
                />
                <span className="mt-3 text-xs font-medium text-slate-600 bg-white px-3 py-1 rounded-full border border-slate-200 shadow-xs">
                  {selectedFile?.name} (Tap to replace)
                </span>
              </div>
            ) : (
              <div className="text-center p-6">
                <div className="w-12 h-12 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center mx-auto mb-3">
                  <UploadCloud className="w-6 h-6" />
                </div>
                <p className="text-sm font-medium text-slate-800">
                  Drag & drop your receipt image here
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  or choose upload / camera below (JPG, PNG, WEBP)
                </p>
              </div>
            )}
          </div>

          {/* Mobile-Friendly Upload & Camera Action Buttons */}
          <div className="grid grid-cols-2 gap-2.5 mt-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="py-2.5 px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <UploadCloud className="w-4 h-4 text-slate-500" />
              Browse File
            </button>

            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="py-2.5 px-3 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Camera className="w-4 h-4 text-indigo-600" />
              Take Photo
            </button>
          </div>

          {error && (
            <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <button
          onClick={handleAnalyze}
          disabled={!selectedFile || isAnalyzing}
          className="mt-5 w-full py-3 px-4 rounded-xl bg-slate-900 hover:bg-indigo-600 disabled:bg-slate-300 text-white font-medium text-sm transition-all flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:cursor-not-allowed"
        >
          {isAnalyzing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Running AI Audit & Accounting Validation...
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              Extract & Validate Receipt
            </>
          )}
        </button>
      </div>

      {/* Right Column: Structured Extraction & Audit Engine Results */}
      <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6">
        {!result ? (
          <div className="h-full min-h-[360px] flex flex-col items-center justify-center text-center px-6">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mb-4">
              <FileText className="w-7 h-7" />
            </div>
            <h3 className="text-base font-semibold text-slate-800">
              Waiting for Receipt Document
            </h3>
            <p className="text-sm text-slate-500 max-w-md mt-1">
              Upload a receipt image on the left panel to view automated line-item extraction, COA code mapping, and real-time math verification.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Status Header */}
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold text-slate-900">{result.merchant_name}</h3>
                  <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                    {result.receipt_number || "NO-INV"}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Transaction Date: <strong className="text-slate-700">{result.transaction_date}</strong> •
                  COA: <strong className="text-indigo-600">{result.suggested_coa_code} ({COA_MAP[result.suggested_coa_code]?.name || "General"})</strong>
                </p>
              </div>

              {result.status === "auto_approved" ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <CheckCircle2 className="w-4 h-4" /> Auto Approved
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                  <AlertTriangle className="w-4 h-4" /> Flagged Review
                </span>
              )}
            </div>

            {/* Audit & Confidence Indicators */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                  <span>AI Confidence</span>
                  <ShieldCheck className="w-4 h-4 text-indigo-600" />
                </div>
                <p className="text-lg font-bold text-slate-900">
                  {Math.round((result.confidence_score || 0) * 100)}%
                </p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                  <span>Math Consistency</span>
                  <Calculator className="w-4 h-4 text-emerald-600" />
                </div>
                <p className="text-sm font-semibold text-slate-900 mt-1">
                  {result.validation_flags?.math_mismatch ? (
                    <span className="text-rose-600">Mismatch Detected</span>
                  ) : (
                    <span className="text-emerald-700">Verified (Exact Match)</span>
                  )}
                </p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                <div className="text-xs text-slate-500 mb-1">Anti-Fraud Check</div>
                <p className="text-sm font-semibold text-slate-900 mt-1">
                  {result.validation_flags?.is_duplicate ? (
                    <span className="text-rose-600">Duplicate SHA-256!</span>
                  ) : result.validation_flags?.over_limit ? (
                    <span className="text-amber-600">Exceeds COA Limit</span>
                  ) : (
                    <span className="text-emerald-700">Clean / Policy OK</span>
                  )}
                </p>
              </div>
            </div>

            {/* Itemized Breakdown Table */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3 font-medium">Item Description</th>
                    <th className="py-2.5 px-3 font-medium text-right">Qty</th>
                    <th className="py-2.5 px-3 font-medium text-right">Unit Price</th>
                    <th className="py-2.5 px-3 font-medium text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(result.items || []).map((item, idx) => (
                    <tr key={idx} className="text-slate-700">
                      <td className="py-2.5 px-3 font-medium">{item.item_name}</td>
                      <td className="py-2.5 px-3 text-right">{item.quantity}</td>
                      <td className="py-2.5 px-3 text-right">{formatMoney(item.unit_price, result.currency)}</td>
                      <td className="py-2.5 px-3 text-right font-semibold">{formatMoney(item.total_price, result.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Accounting Summary */}
            <div className="bg-slate-900 text-white rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-wrap gap-4 text-xs text-slate-300">
                <div>
                  <span className="block text-slate-400">Subtotal</span>
                  <span className="font-semibold text-white">{formatMoney(result.subtotal_amount, result.currency)}</span>
                </div>
                <div>
                  <span className="block text-slate-400">Tax (VAT/PB1)</span>
                  <span className="font-semibold text-white">{formatMoney(result.tax_amount, result.currency)}</span>
                </div>
                <div>
                  <span className="block text-slate-400">Service</span>
                  <span className="font-semibold text-white">{formatMoney(result.service_charge_amount, result.currency)}</span>
                </div>
              </div>
              <div className="text-left sm:text-right">
                <span className="block text-xs text-indigo-300">Grand Total</span>
                <span className="text-xl font-bold tracking-tight">
                  {formatMoney(result.total_amount, result.currency)}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
