import { useState, useEffect, useMemo } from "react";
import {
  CheckCircle2,
  AlertTriangle,
  Download,
  Sparkles,
  Search,
  Eye,
  ShieldCheck,
  TrendingUp,
  Layers,
  XCircle,
} from "lucide-react";
import {
  fetchClaims,
  INITIAL_DEMO_CLAIMS,
  COA_MAP,
  getCsvExportUrl,
} from "./services/api";
import ReceiptUploader from "./components/ReceiptUploader";
import AuditModal from "./components/AuditModal";

export default function App() {
  const [isDemoMode, setIsDemoMode] = useState(true);
  const [userId, setUserId] = useState("");
  const [claims, setClaims] = useState(INITIAL_DEMO_CLAIMS);
  const [activeTab, setActiveTab] = useState("scanner"); // 'scanner' | 'claims'
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedClaim, setSelectedClaim] = useState(null);
  const [loadingClaims, setLoadingClaims] = useState(false);

  useEffect(() => {
    let mounted = true;
    async function load() {
      setLoadingClaims(true);
      try {
        const data = await fetchClaims(isDemoMode, INITIAL_DEMO_CLAIMS);
        if (mounted) setClaims(data);
      } catch (err) {
        console.error(err);
      } finally {
        if (mounted) setLoadingClaims(false);
      }
    }
    load();
    return () => {
      mounted = false;
    };
  }, [isDemoMode]);

  const kpis = useMemo(() => {
    const totalAmount = claims.reduce((sum, c) => sum + (Number(c.total_amount) || 0), 0);
    const autoApprovedCount = claims.filter((c) => c.status === "auto_approved" || c.status === "approved").length;
    const flaggedCount = claims.filter((c) => c.status === "flagged_review").length;
    const autoRate = claims.length ? Math.round((autoApprovedCount / claims.length) * 100) : 0;

    return { totalAmount, autoApprovedCount, flaggedCount, autoRate };
  }, [claims]);

  const filteredClaims = useMemo(() => {
    return claims.filter((c) => {
      const matchesStatus = statusFilter === "all" || c.status === statusFilter;
      const matchesSearch =
        c.merchant_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.suggested_coa_code?.includes(searchQuery);
      return matchesStatus && matchesSearch;
    });
  }, [claims, statusFilter, searchQuery]);

  const handleClaimCreated = (newClaim) => {
    setClaims((prev) => [newClaim, ...prev]);
  };

  const handleClaimReviewed = (claimId, newStatus, reviewerNotes) => {
    setClaims((prev) =>
      prev.map((c) =>
        c.id === claimId
          ? { ...c, status: newStatus, reviewer_notes: reviewerNotes }
          : c
      )
    );
  };

  const handleExportCsv = () => {
    if (isDemoMode) {
      const headers = [
        "Date,COA Code,Account Name,Merchant,Receipt No,Currency,Subtotal,Tax,Service Charge,Total,Status",
      ];
      const exportable = claims.filter(
        (c) => c.status === "approved" || c.status === "auto_approved"
      );
      const escapeCsv = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;
      const rows = exportable.map((c) =>
        [
          c.transaction_date,
          c.suggested_coa_code || "",
          COA_MAP[c.suggested_coa_code]?.name || "",
          c.merchant_name,
          c.receipt_number || "-",
          c.currency,
          c.subtotal_amount,
          c.tax_amount,
          c.service_charge_amount,
          c.total_amount,
          c.status,
        ]
          .map(escapeCsv)
          .join(",")
      );
      const blob = new Blob([headers.concat(rows).join("\n")], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "autoburse_journal_export.csv";
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    window.open(getCsvExportUrl(), "_blank");
  };

  const formatMoney = (val, currency = "IDR") =>
    new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency,
      maximumFractionDigits: currency === "IDR" ? 0 : 2,
    }).format(val || 0);

  const renderStatusBadge = (status) => {
    switch (status) {
      case "auto_approved":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/80">
            <CheckCircle2 className="w-3.5 h-3.5" /> Auto Approved
          </span>
        );
      case "approved":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200/80">
            <ShieldCheck className="w-3.5 h-3.5" /> Verified Approved
          </span>
        );
      case "rejected":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-rose-50 text-rose-700 border border-rose-200/80">
            <XCircle className="w-3.5 h-3.5" /> Rejected
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200/80">
            <AlertTriangle className="w-3.5 h-3.5" /> Flagged Review
          </span>
        );
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-3">
              <img 
                src="/favicon.svg" 
                alt="AutoBurse Logo" 
                className="w-9 h-9 rounded-xl shadow-sm"
              />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-base tracking-tight text-slate-900">AutoBurse</span>
                <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-indigo-50 text-indigo-700">
                  Enterprise Audit
                </span>
              </div>
              <p className="text-[11px] text-slate-500 hidden sm:block">
                Automated Expense Reimbursement & Vision-LLM Accounting Engine
              </p>
            </div>
          </div>

                    {/* Mode Switcher & User ID Input */}
          <div className="flex items-center gap-3">
            {!isDemoMode && (
              <div className="relative group hidden md:block">
                <input
                  type="text"
                  value={userId}
                  onChange={(e) => setUserId(e.target.value)}
                  placeholder="Paste Supabase User UUID..."
                  className="w-60 text-xs px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />

                {/* Hover Tooltip with 1-Click Auto-Fill */}
                <div className="invisible opacity-0 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100 transition-all duration-150 absolute left-0 top-full pt-2 z-50">
                  <div className="flex items-center gap-2 whitespace-nowrap rounded-lg bg-slate-900 px-3 py-2 text-[11px] text-white shadow-lg border border-slate-700">
                    <span className="text-slate-400">Test UUID:</span>
                    <code className="font-mono text-emerald-400 select-all">
                      11111111-1111-1111-1111-111111111111
                    </code>
                    <button
                      type="button"
                      onClick={() => setUserId("11111111-1111-1111-1111-111111111111")}
                      className="ml-1 rounded bg-indigo-600 hover:bg-indigo-500 px-2 py-0.5 text-[10px] font-semibold text-white cursor-pointer"
                    >
                      Fill
                    </button>
                  </div>
                </div>
              </div>
            )}

            <button
              onClick={() => setIsDemoMode(!isDemoMode)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                isDemoMode
                  ? "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                  : "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
              }`}
            >
              {isDemoMode ? "● Presentation Demo Mode" : "● Live FastAPI Connected"}
            </button>

            <button
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium shadow-xs cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Export Journal CSV</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* KPI Executive Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Total Claim Volume</span>
              <TrendingUp className="w-4 h-4 text-indigo-600" />
            </div>
            <p className="text-2xl font-bold text-slate-900 mt-2">{formatMoney(kpis.totalAmount, "IDR")}</p>
            <p className="text-xs text-slate-400 mt-1">From {claims.length} recorded transactions</p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Straight-Through Approval</span>
              <Sparkles className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-2xl font-bold text-slate-900 mt-2">{kpis.autoRate}%</p>
            <p className="text-xs text-emerald-600 mt-1">{kpis.autoApprovedCount} claims auto-approved</p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Human-in-the-Loop Queue</span>
              <AlertTriangle className="w-4 h-4 text-amber-500" />
            </div>
            <p className="text-2xl font-bold text-slate-900 mt-2">{kpis.flaggedCount}</p>
            <p className="text-xs text-amber-600 mt-1">Requires Finance team verification</p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>COA Mapping Accuracy</span>
              <Layers className="w-4 h-4 text-indigo-600" />
            </div>
            <p className="text-2xl font-bold text-slate-900 mt-2">5 Active Accounts</p>
            <p className="text-xs text-slate-400 mt-1">Accounts 6101 – 6105 ready for posting</p>
          </div>
        </section>

        {/* Navigation Tabs */}
        <div className="flex items-center justify-between border-b border-slate-200">
          <div className="flex gap-6">
            <button
              onClick={() => setActiveTab("scanner")}
              className={`pb-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                activeTab === "scanner"
                  ? "border-indigo-600 text-indigo-600"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              1. AI Receipt Scanner & Extraction
            </button>
            <button
              onClick={() => setActiveTab("claims")}
              className={`pb-3 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 cursor-pointer ${
                activeTab === "claims"
                  ? "border-indigo-600 text-indigo-600"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <span>2. Claims & Audit Queue</span>
              {kpis.flaggedCount > 0 && (
                <span className="px-2 py-0.5 text-xs rounded-full bg-amber-100 text-amber-800">
                  {kpis.flaggedCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Tab 1: AI Receipt Scanner */}
        {activeTab === "scanner" && (
          <ReceiptUploader
            userId={userId}
            isDemoMode={isDemoMode}
            onClaimCreated={handleClaimCreated}
          />
        )}

        {/* Tab 2: Claims & HITL Audit Table */}
        {activeTab === "claims" && (
          <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            {/* Filter Bar */}
            <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {[
                  { id: "all", label: "All Claims" },
                  { id: "flagged_review", label: "Flagged Review" },
                  { id: "auto_approved", label: "Auto Approved" },
                  { id: "approved", label: "Verified Approved" },
                  { id: "rejected", label: "Rejected" },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setStatusFilter(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      statusFilter === f.id
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search merchant or COA code..."
                  className="pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 w-full sm:w-64 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3.5 px-4 font-semibold">Merchant & Invoice</th>
                    <th className="py-3.5 px-4 font-semibold">Date</th>
                    <th className="py-3.5 px-4 font-semibold">COA Category</th>
                    <th className="py-3.5 px-4 font-semibold text-right">Total Amount</th>
                    <th className="py-3.5 px-4 font-semibold text-center">AI Score</th>
                    <th className="py-3.5 px-4 font-semibold">Audit Status</th>
                    <th className="py-3.5 px-4 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingClaims ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-400">
                        Loading claims...
                      </td>
                    </tr>
                  ) : filteredClaims.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-400">
                        No claims match the current filter.
                      </td>
                    </tr>
                  ) : (
                    filteredClaims.map((claim) => (
                      <tr key={claim.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900">{claim.merchant_name}</div>
                          <div className="text-[11px] font-mono text-slate-400">
                            {claim.receipt_number || claim.id}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-slate-600">{claim.transaction_date}</td>
                        <td className="py-3.5 px-4">
                          <span className="font-mono font-semibold text-indigo-600">
                            {claim.suggested_coa_code}
                          </span>{" "}
                          <span className="text-slate-500">
                            {COA_MAP[claim.suggested_coa_code]?.name}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-bold text-slate-900">
                          {formatMoney(claim.total_amount, claim.currency)}
                        </td>
                        <td className="py-3.5 px-4 text-center font-medium text-slate-700">
                          {Math.round((claim.confidence_score || 0) * 100)}%
                        </td>
                        <td className="py-3.5 px-4">{renderStatusBadge(claim.status)}</td>
                        <td className="py-3.5 px-4 text-right">
                          <button
                            onClick={() => setSelectedClaim(claim)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 font-medium transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" /> Inspect
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>

      {/* Side-by-Side Audit Modal */}
      <AuditModal
        key={selectedClaim?.id || "empty"}
        claim={selectedClaim}
        reviewerId={userId}
        isDemoMode={isDemoMode}
        onClose={() => setSelectedClaim(null)}
        onReviewed={handleClaimReviewed}
      />
    </div>
  );
}