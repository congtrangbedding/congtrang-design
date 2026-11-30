-- HOMIES Phase 02 seed (idempotent; safe to re-run).
-- Seed: Seasonal Commercial Rubric v0.1 (SEASONAL only; proposed, expert-informed weights)
-- ---------------------------------------------------------------------------
INSERT INTO "EvaluationRubric" ("productLineId", "version", "status", "criteria", "notes")
SELECT pl.id, 'v0.1', 'PROPOSED',
  '[{"key":"firstImpression","label":"First impression","weight":20},
    {"key":"designDifferentiation","label":"Design differentiation","weight":15},
    {"key":"eyeCatchingColors","label":"Eye-catching colors","weight":15},
    {"key":"marketTiming","label":"Market timing and seasonality","weight":15},
    {"key":"composition","label":"Composition","weight":10},
    {"key":"vietnamMarketFit","label":"Vietnamese market fit","weight":10},
    {"key":"artisticTypography","label":"Artistic typography","weight":5},
    {"key":"characterEmotion","label":"Character and emotion","weight":5},
    {"key":"commercialMessage","label":"Commercial message","weight":5}]'::jsonb,
  'Proposed expert-informed weights, not empirically trained. Applies to SEASONAL only.'
FROM "ProductLine" pl WHERE pl.code = 'SEASONAL'
ON CONFLICT ("productLineId", "version") DO NOTHING;

-- Default knowledge-retrieval limits (founder-configurable in Cài đặt).
INSERT INTO "ApplicationSetting" ("key", "value") VALUES
  ('retrievalLimits', '{"golden":3,"positive":3,"negative":2,"rules":10}'::jsonb)
ON CONFLICT ("key") DO NOTHING;
