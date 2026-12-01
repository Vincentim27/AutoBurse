-- ============================================================================
-- AutoBurse — PostgreSQL Database Schema, RLS Policies & Seed Data
-- Target Platform: Supabase (PostgreSQL 15+)
-- ============================================================================

-- 1. User Profiles Table (Linked to Supabase Auth)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL DEFAULT 'employee' CHECK (role IN ('employee', 'finance_admin')),
  department TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Expense Categories (Chart of Accounts / COA) Table
CREATE TABLE IF NOT EXISTS public.expense_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coa_code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  max_limit_idr NUMERIC(15,2) NOT NULL DEFAULT 500000,
  requires_tax_invoice BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Main Reimbursement Claims Table (Transaction Header & AI Output)
CREATE TABLE IF NOT EXISTS public.expense_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  category_id UUID REFERENCES public.expense_categories(id) ON DELETE SET NULL,

  -- Storage Reference & Anti-Fraud Hash
  receipt_storage_path TEXT NOT NULL,
  image_sha256 TEXT NOT NULL,

  -- Extracted & Editable Receipt Metadata
  merchant_name TEXT NOT NULL,
  merchant_normalized TEXT NOT NULL,
  receipt_number TEXT,
  transaction_date DATE NOT NULL,
  currency TEXT NOT NULL DEFAULT 'IDR',

  -- Financial Components & Tax
  subtotal_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  tax_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  service_charge_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(15,2) NOT NULL,

  -- AI Metadata & Validation Flags
  ai_confidence_score NUMERIC(4,3),
  ai_raw_json JSONB NOT NULL,
  validation_flags JSONB NOT NULL DEFAULT '{"is_duplicate": false, "math_mismatch": false, "over_limit": false}'::jsonb,

  -- Human-in-the-Loop Approval Workflow
  status TEXT NOT NULL DEFAULT 'pending_review' CHECK (
    status IN ('auto_approved', 'pending_review', 'flagged_review', 'approved', 'rejected')
  ),
  reviewer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewer_notes TEXT,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Performance Indexes for Anti-Fraud Deduplication & Dashboard Filtering
CREATE INDEX IF NOT EXISTS idx_claims_sha256
  ON public.expense_claims(image_sha256);

CREATE INDEX IF NOT EXISTS idx_claims_duplicate_heuristic
  ON public.expense_claims(merchant_normalized, transaction_date, total_amount);

CREATE INDEX IF NOT EXISTS idx_claims_user_status
  ON public.expense_claims(user_id, status);

-- 4. Receipt Line Items Table
CREATE TABLE IF NOT EXISTS public.expense_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id UUID NOT NULL REFERENCES public.expense_claims(id) ON DELETE CASCADE,
  item_name TEXT NOT NULL,
  quantity NUMERIC(10,2) NOT NULL DEFAULT 1,
  unit_price NUMERIC(15,2) NOT NULL,
  total_price NUMERIC(15,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Immutable Audit Trail Table
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id UUID NOT NULL REFERENCES public.expense_claims(id) ON DELETE CASCADE,
  actor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  action TEXT NOT NULL, -- e.g. 'AI_CREATED', 'HUMAN_REVIEW_APPROVED', 'HUMAN_REVIEW_REJECTED'
  old_values JSONB,
  new_values JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Enable Row Level Security (RLS) on All Tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- 7. Row Level Security Access Policies
CREATE POLICY "Users can view own profile, Finance views all"
ON public.profiles FOR SELECT TO authenticated USING (
  auth.uid() = id OR
  EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'finance_admin')
);

CREATE POLICY "Categories readable by authenticated users"
ON public.expense_categories FOR SELECT TO authenticated USING (true);

CREATE POLICY "Employees view own claims, Finance views all"
ON public.expense_claims FOR SELECT TO authenticated USING (
  auth.uid() = user_id OR
  EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'finance_admin')
);

CREATE POLICY "Employees insert own claims"
ON public.expense_claims FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Finance admins update any claim"
ON public.expense_claims FOR UPDATE TO authenticated USING (
  EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'finance_admin')
);

CREATE POLICY "Users view items for accessible claims"
ON public.expense_items FOR SELECT TO authenticated USING (
  EXISTS (
    SELECT 1 FROM public.expense_claims c
    WHERE c.id = claim_id AND (
      c.user_id = auth.uid() OR
      EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'finance_admin')
    )
  )
);

CREATE POLICY "Finance admins view audit logs"
ON public.audit_logs FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'finance_admin')
);

-- 8. Private Storage Bucket Initialization
INSERT INTO storage.buckets (id, name, public)
VALUES ('receipts', 'receipts', false)
ON CONFLICT (id) DO NOTHING;

-- 9. Seed Data: Standard Accounting Categories (COA 6101 - 6105)
INSERT INTO public.expense_categories (coa_code, name, max_limit_idr, requires_tax_invoice) VALUES
  ('6101', 'Meals & Client Entertainment', 250000, FALSE),
  ('6102', 'Transportation & Fuel', 300000, FALSE),
  ('6103', 'Office Supplies & Printing', 500000, TRUE),
  ('6104', 'Software & Cloud Subscriptions', 1500000, TRUE),
  ('6105', 'Travel & Accommodation', 2500000, TRUE)
ON CONFLICT (coa_code) DO NOTHING;

-- 10. Seed Data: Demo Finance Admin User (Supabase Auth + Public Profile)
INSERT INTO auth.users (
  id,
  instance_id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
) VALUES (
  '11111111-1111-1111-1111-111111111111',
  '00000000-0000-0000-0000-000000000000',
  'authenticated',
  'authenticated',
  'vincent@autoburse.ai',
  '',
  NOW(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{"full_name":"Vincent Timothy"}'::jsonb,
  NOW(),
  NOW()
) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.profiles (id, full_name, email, role, department) VALUES
  ('11111111-1111-1111-1111-111111111111', 'Vincent Timothy', 'vincent@autoburse.ai', 'finance_admin', 'Finance & Operations')
ON CONFLICT (id) DO NOTHING;


-- 11. Grant schema access
GRANT USAGE ON SCHEMA public TO postgres, anon, authenticated, service_role;

-- 12. Grant table permissions on expense_claims
GRANT ALL PRIVILEGES ON TABLE public.expense_claims TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.expense_categories TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.expense_items TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.audit_logs TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.expense_claims TO authenticated;

-- 13. Grant sequence permissions (prevents errors on auto-incrementing IDs)
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role, authenticated;

-- 14. Apply automatically to any future tables you create via SQL
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO service_role;
