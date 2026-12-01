# Founder Alignment (Phase 04)

Compares independent AI assessments with the founder's later evaluation of the **same version**
(`computeAlignment` in `src/modules/quality/analysis.ts`; shown in Bộ nhớ HOMIES → Đánh giá artwork and on the dashboard).

## Pairs

- AI evaluation: `COMPLETED`, `independent = true` (adjudications excluded), provider ≠ MOCK (Manual imports count as
  the AI they came from).
- It must be created **before** the founder's first evaluation of that version; the earliest per provider is used.
- Raw AI scores are never modified. Any future calibration adjustment must be stored separately and validated on
  examples not used to derive it.

## Metrics (from saved rows only)

| Metric | Definition |
|---|---|
| MAE aesthetic / commercial | mean of \|AI − founder\| over pairs |
| Mean difference | mean of (AI − founder): positive = AI more generous |
| By provider / by product line | same metrics per group, with sample counts |
| Pairwise agreement | founder A/B choices where both versions have an independent AI score: AI prefers the higher (aesthetic + commercial)/2; "both / neither" are counted separately |
| Confidence distribution | AI confidence of the paired evaluations |

Below the configured minimum (default 5 pairs) the UI shows **"Chưa đủ dữ liệu đánh giá."** with the actual counts.

Suggested future targets (not Phase 04 requirements, never forced): MAE ≤ 5 points, pairwise agreement ≥ 85 %.
