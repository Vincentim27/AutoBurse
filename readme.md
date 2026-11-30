# AutoBurse

**Automated Expense Reimbursement & Vision-LLM Accounting Engine**

AutoBurse automates receipt ingestion, line-item extraction, anti-fraud deduplication, Chart of Accounts (COA) policy validation, Human-in-the-Loop (HITL) finance auditing, and accounting journal CSV export.

---

## Architecture Flow

![AutoBurse End-to-End Architecture & Audit Flow](docs/architecture-flow.jpg)

### How It Works

1. **Receipt Ingestion (`POST /api/v1/receipts/analyze-and-create`)**
   - Accepts receipt images (`JPG`, `PNG`, `WEBP`) alongside a Supabase `user_id` UUID.
   - Computes the file's `SHA-256` hash (`image_sha256`) and uploads the original image to the private `receipts` Supabase Storage bucket (`{user_id}/{uuid}.{ext}`).

2. **Multimodal Vision-LLM Extraction & Self-Correction Loop (`backend/ai_extractor.py`)**
   - Uses **Gemini 2.5 Flash** (`google-genai`) with strict Pydantic structured JSON output (`ReceiptExtractionSchema`) to extract merchant details, invoice number, transaction date (`YYYY-MM-DD`), currency, itemized breakdown, taxes, service charges, grand total, suggested COA code (`6101`–`6105`), and confidence score.
   - Verifies the accounting equation (`subtotal_amount + tax_amount + service_charge_amount = total_amount`) using currency-aware tolerance (`5.0` for `IDR`/`JPY`/`KRW`/`VND`, `0.02` for other currencies such as `USD`, `EUR`, and `SGD`).
   - Whenever a math mismatch occurs, automatically triggers a self-correction retry loop (up to `max_retries=2`) feeding the exact discrepancy back to the model.

3. **Automated Accounting & Anti-Fraud Validation (`backend/validator.py`)**
   - **Duplicate Detection:** Checks both exact file hash (`image_sha256`) and heuristic match (`merchant_normalized` + `transaction_date` + `total_amount`).
   - **Policy Limit Enforcement:** Converts non-IDR totals to IDR using historical transaction-date FX rates from `api.frankfurter.app` (with safe static fallbacks) and compares against `expense_categories.max_limit_idr`.
   - **Confidence Threshold:** Flags extractions where `confidence_score < 0.85`.
   - **Routing:** Claims with zero flags are marked `auto_approved`; flagged claims are routed to `flagged_review` for Finance review.

4. **Database Persistence & Immutable Audit Trail (`database/schema.sql`)**
   - Persists headers in `expense_claims`, itemized rows in `expense_items`, and an initial `AI_CREATED` snapshot in `audit_logs`.
   - Row Level Security (RLS) restricts employees to their own records while granting `finance_admin` users full audit visibility.

5. **Finance HITL Audit Workspace & Journal Export (`frontend/` + `backend/main.py`)**
   - `GET /api/v1/claims` returns claims enriched with COA metadata, line items, and 1-hour temporary signed URLs for private receipt image previews.
   - `PATCH /api/v1/claims/{claim_id}/review` allows Finance reviewers to inspect flagged claims side-by-side with the receipt image, record audit notes, approve or reject claims, and log `HUMAN_REVIEW_APPROVED` / `HUMAN_REVIEW_REJECTED` entries in `audit_logs`.
   - `GET /api/v1/claims/export/csv` streams all `approved` and `auto_approved` claims as `autoburse_journal_export.csv`.
   - Includes a **Presentation Demo Mode** toggle in the frontend navbar to test the full UI workflow without a live backend or Supabase connection.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, Vite 8, Tailwind CSS v4, Lucide React |
| **Backend** | Python, FastAPI, Uvicorn, Pydantic v2, `google-genai`, `supabase`, `httpx`, `python-dotenv` |
| **AI & External APIs** | Google Gemini 2.5 Flash (`gemini-2.5-flash`), Frankfurter FX API (`api.frankfurter.app`) |
| **Database & Storage** | Supabase (PostgreSQL 15+ with RLS, Private Storage bucket `receipts`) |

---

## Project Structure

```text
AutoBurse/
├── backend/
│   ├── ai_extractor.py      # Gemini 2.5 Flash extraction + math self-correction loop
│   ├── main.py              # FastAPI app, REST endpoints & signed URL helper
│   ├── requirements.txt     # Python dependencies
│   ├── schemas.py           # Pydantic extraction & review schemas
│   └── validator.py         # Anti-fraud deduplication, FX conversion & COA policy checks
├── database/
│   └── schema.sql           # PostgreSQL schema, RLS policies, storage bucket & seed data
├── docs/
│   └── architecture-flow.jpg
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   └── src/
│       ├── App.jsx          # Main dashboard, KPIs, claims queue & CSV export
│       ├── components/
│       │   ├── AuditModal.jsx       # Side-by-side HITL receipt inspection modal
│       │   └── ReceiptUploader.jsx  # Drag-and-drop receipt scanner & extraction view
│       ├── index.css
│       ├── main.jsx
│       └── services/
│           └── api.js       # REST API client, COA map & demo mode mock data
└── readme.md
```

---

## Chart of Accounts (COA) Policy Limits

Seeded in [`database/schema.sql`](database/schema.sql) and mirrored in [`frontend/src/services/api.js`](frontend/src/services/api.js):

| COA Code | Account Name | Policy Limit (IDR) | Tax Invoice Required |
| --- | --- | ---: | :---: |
| `6101` | Meals & Client Entertainment | 250,000 | No |
| `6102` | Transportation & Fuel | 300,000 | No |
| `6103` | Office Supplies & Printing | 500,000 | Yes |
| `6104` | Software & Cloud Subscriptions | 1,500,000 | Yes |
| `6105` | Travel & Accommodation | 2,500,000 | Yes |

---

## API Reference

Base URL: `http://127.0.0.1:8000/api/v1`

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/receipts/analyze-and-create` | Upload a receipt image (`file`) and `user_id` (`multipart/form-data`), run AI extraction + validation, and create a claim. |
| `GET` | `/claims` | List claims (optional `status` and `category_id` query params) with COA info, line items, and 1-hour signed receipt URLs. |
| `PATCH` | `/claims/{claim_id}/review` | Submit a Finance review (`reviewer_id`, `status`: `approved` \| `rejected`, optional `reviewer_notes` and field edits) and append to `audit_logs`. |
| `GET` | `/claims/export/csv` | Stream `approved` and `auto_approved` claims as `autoburse_journal_export.csv`. |

---

## Getting Started

### 1. Database Setup (Supabase)

1. Create a new Supabase project.
2. Run [`database/schema.sql`](database/schema.sql) in the Supabase SQL Editor. This creates:
   - Tables: `profiles`, `expense_categories`, `expense_claims`, `expense_items`, and `audit_logs`
   - Row Level Security (RLS) policies
   - Private storage bucket: `receipts`
   - Seed COA categories (`6101`–`6105`)
   - Demo Finance Admin user (`vincent@autoburse.ai`, UUID: `11111111-1111-1111-1111-111111111111`)

### 2. Backend Setup

```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
```

Create `backend/.env` with the following environment variables:

```env
SUPABASE_URL=https://your-project-id.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
GEMINI_API_KEY=your-google-gemini-api-key
```

Start the FastAPI server:

```bash
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

Interactive API docs will be available at `http://127.0.0.1:8000/docs`.

### 3. Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

Open the app at `http://127.0.0.1:5173` (or `http://localhost:5173`).

- **Presentation Demo Mode** is enabled by default for instant preview without backend credentials.
- Switch to **Live FastAPI Connected** in the top bar and paste a valid Supabase User UUID (e.g., `11111111-1111-1111-1111-111111111111` from the seed data) to test end-to-end uploads, database persistence, and HITL auditing.

### Useful Frontend Scripts

```bash
cd frontend
npm run lint     # Run ESLint checks
npm run build    # Build production bundle into frontend/dist
```
