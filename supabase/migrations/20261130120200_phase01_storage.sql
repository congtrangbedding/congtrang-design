-- HOMIES Phase 01 — private image storage.
--
--   homies-references : original reference images, byte-for-byte (PNG/JPEG/WebP, ≤ 30 MB)
--   homies-previews   : compressed WebP previews generated with Sharp (≤ 5 MB)
--
-- Both buckets are PRIVATE. Files are read through short-lived signed URLs created
-- server-side for signed-in HOMIES members.
-- There is NO update policy, so existing objects can never be overwritten (upsert is refused).
-- Delete is allowed only for objects that no database row references (rollback of a failed
-- upload); a referenced original or preview can never be deleted by the app.
-- Sized for Supabase Free (1 GB total storage, 50 MB max object size).

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('homies-references', 'homies-references', false, 31457280, ARRAY['image/png', 'image/jpeg', 'image/webp']),
  ('homies-previews',   'homies-previews',   false, 5242880,  ARRAY['image/webp'])
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY "homies members read images" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id IN ('homies-references', 'homies-previews') AND (SELECT public.is_app_member()));

CREATE POLICY "homies members upload images" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id IN ('homies-references', 'homies-previews') AND (SELECT public.is_app_member()));

CREATE POLICY "homies members remove unreferenced uploads" ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id IN ('homies-references', 'homies-previews')
    AND (SELECT public.is_app_member())
    AND NOT EXISTS (
      SELECT 1 FROM public."ReferenceArtwork" r
      WHERE r."storageKey" = storage.objects.name
         OR r."previewKey" = storage.objects.name
         OR r."thumbKey" = storage.objects.name
    )
  );

-- Health information safe for unauthenticated callers: booleans and counts only, no content.
CREATE OR REPLACE FUNCTION public.app_health() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'database', true,
    'productLines', (SELECT COUNT(*) FROM public."ProductLine"),
    'rlsEnabled', (
      SELECT bool_and(c.relrowsecurity) FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname IN (
        'ProductLine', 'ReferenceArtwork', 'ExpertEvaluation', 'ExpertRule', 'ApplicationSetting',
        '_ExpertRuleToProductLine', '_RuleSourceEvaluations', 'AppMember')
    ),
    'buckets', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', b.id, 'public', b.public) ORDER BY b.id), '[]'::jsonb)
      FROM storage.buckets b WHERE b.id IN ('homies-references', 'homies-previews')
    )
  );
$$;
REVOKE ALL ON FUNCTION public.app_health() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_health() TO anon, authenticated;
