# Smart Quality Loop (Phase 04)

## Recommendations (`buildRecommendations`)

Each recommendation: weakness, evidence, severity, correction, elements to keep, relevant founder rule, expected
benefit, risk, method (`IMAGE_EDIT`, `REGENERATE`, `TEXT_LAYER_CORRECTION`, `BRAND_LAYER_CORRECTION`,
`CROP_OR_PADDING`, `MANUAL_EDIT`, `NO_CHANGE`).
Deterministic corrections come first: ratio/orientation FAIL → crop/pad; wrong text → text layer; signature problem →
brand layer. AI recommendations of the selected version follow (de-duplicated, ordered by severity). Nothing is applied
automatically: IMAGE_EDIT offers the Phase 03 refinement (new version, cost confirmation); others link to the Phase 03
tools in Bước 5.

## Manual loop (default)

current version → issues → instruction → estimate → authorised execution → **new immutable version** → run QC again →
evaluate the new image → before/after comparison (Bước 6 "So sánh với phiên bản trước") → the founder keeps the
preferred version. A new version is never assumed better and no score is carried over.

## Bounded automatic mode (`src/modules/quality/loop.ts`) — DISABLED by default

Requirements: Cài đặt → Kiểm duyệt "Cho phép vòng lặp" + a cost ceiling; per run an explicit opt-in; a baseline AI
evaluation of the start version by the same vision provider.

- At most `min(requested, setting, 2)` cycles (DB check `maxCycles BETWEEN 1 AND 2`, cycles ≤ maxCycles).
- Each cycle: most severe IMAGE_EDIT recommendation → cost check (spent + edit + evaluation ≤ run ceiling) → Phase 03
  refinement job (project attempt limit and shared monthly budget enforced there) → generation step → QC on the new
  image → AI evaluation of the new image → improvement = change of mean (aesthetic + commercial).
- Stops on: max cycles, improvement < configured minimum (default 2), new-version QC FAIL, provider failure or unknown
  outcome (never re-sent), cost ceiling, budget refusal, no IMAGE_EDIT recommendation left, user "Dừng".
- Browser-driven, one step per request (nothing runs after the page is closed). It never approves anything.
- One running loop per candidate (unique index); history in `QualityLoopRun.cycles` (append-only, guarded).
