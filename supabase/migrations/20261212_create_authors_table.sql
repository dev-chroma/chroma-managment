-- =============================================================================
-- CHROMADIARIES WORKSPACE - AUTHORS DIRECTORY TABLE
-- Stores registered youth authors managed from System Control Settings
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.authors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  pen_name text,
  dob text,
  email text,
  phone text,
  profile_link text,
  age integer,
  institution text,
  district text,
  state text,
  country text DEFAULT 'India',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_authors_full_name ON public.authors (lower(full_name));

ALTER TABLE public.authors ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow anon read authors" ON public.authors;
CREATE POLICY "Allow anon read authors" ON public.authors
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow anon write authors" ON public.authors;
CREATE POLICY "Allow anon write authors" ON public.authors
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
