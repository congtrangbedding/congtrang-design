-- HOMIES Phase 04 settings. Idempotent: existing (founder-edited) values are never overwritten.
-- The founder quality target re-uses the existing "qualityTargetScore" (95). No provider or model is seeded: the
-- preferred evaluation provider defaults to MANUAL (no paid call), and automatic refinement is disabled.
INSERT INTO "ApplicationSetting" ("key", "value", "updatedAt") VALUES
  ('qualitySettings', '{
     "evaluationProvider": "MANUAL",
     "evaluationMode": "STANDARD",
     "disagreementThreshold": 8,
     "maxRefinementCycles": 2,
     "autoRefinementEnabled": false,
     "autoLoopCostCeilingVnd": null,
     "minImprovementPoints": 2,
     "maxCostPerProjectVnd": null,
     "goldenSuggestion": {"aesthetic": 95, "commercial": 95, "minConfidence": "HIGH"},
     "thumbnailSizes": [120, 200, 320],
     "minAlignmentSamples": 5,
     "qc": {"requireSignature": true, "minShortSidePx": 1024, "ratioTolerancePct": 1, "maxFileMb": 30, "minDpi": null}
   }'::jsonb, now())
ON CONFLICT ("key") DO NOTHING;
