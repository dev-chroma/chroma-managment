-- =============================================================================
-- CHROMADIARIES WORKSPACE - ADD DOB COLUMN TO AUTHORS TABLE
-- Supports Date of Birth (YYYY-MM-DD) in Authors Directory & Bulk Author Import
-- =============================================================================

ALTER TABLE public.authors
  ADD COLUMN IF NOT EXISTS dob text;
