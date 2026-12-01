-- HOMIES Phase 03 settings. Idempotent: existing (founder-edited) values are never overwritten.
-- Provider models and prices are NOT seeded: they are configured by the founder in Cài đặt.
INSERT INTO "ApplicationSetting" ("key", "value") VALUES
  ('imageConcurrencyLimit', '2'::jsonb),
  ('imageAttemptStaleMinutes', '15'::jsonb),
  ('storageQuotaMb', '1024'::jsonb),
  ('storageWarningPercents', '[70, 85, 95]'::jsonb)
ON CONFLICT ("key") DO NOTHING;
