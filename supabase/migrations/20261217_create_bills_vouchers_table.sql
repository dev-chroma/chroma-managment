-- =============================================================================
-- CHROMADIARIES WORKSPACE - BILLS & VOUCHERS TABLE
-- Stores uploaded/camera-captured Bills (with Google Drive metadata) & A4 Vouchers
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.bills_vouchers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  record_type text NOT NULL CHECK (record_type IN ('bill', 'voucher')),
  bill_no text NOT NULL,
  date text NOT NULL,
  account text NOT NULL,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  total_debit numeric(12, 2) NOT NULL DEFAULT 0,
  total_credit numeric(12, 2) NOT NULL DEFAULT 0,
  net_total numeric(12, 2) NOT NULL DEFAULT 0,
  remarks text,
  attachment_data_url text,
  attachment_name text,
  attachment_mime text,
  drive_file_id text,
  drive_file_url text,
  drive_synced_at timestamptz,
  signatures jsonb DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bills_vouchers_bill_no ON public.bills_vouchers (bill_no);
CREATE INDEX IF NOT EXISTS idx_bills_vouchers_type ON public.bills_vouchers (record_type);

ALTER TABLE public.bills_vouchers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow anon read bills_vouchers" ON public.bills_vouchers;
CREATE POLICY "Allow anon read bills_vouchers" ON public.bills_vouchers
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow anon write bills_vouchers" ON public.bills_vouchers;
CREATE POLICY "Allow anon write bills_vouchers" ON public.bills_vouchers
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
