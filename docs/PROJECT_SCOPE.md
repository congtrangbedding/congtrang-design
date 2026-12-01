# Project Scope — HOMIES AI Design Studio V1.0 (Lean Premium)

## 1. Business context

HOMIES is a Vietnamese ecommerce trading and brand-development business for home
textiles. It does **not** manufacture; it works with independent external
manufacturers. The founder has extensive experience judging which rug designs sell.

The goal is **not** mass artwork generation. The goal is a small number of
exceptional, distinctive, commercially attractive **Master Artworks**, created with
AI assistance and the founder's preserved expert knowledge.

## 2. Core principles

Quality First · Founder Intelligence · Commercial Relevance · Vietnamese Market First ·
Human Final Approval · Provider Independence · Cost Control · Zero Defect Target ·
Preserve Approved Artwork · Keep Software Simple.

## 3. Targets

| Target | Value |
|---|---|
| Approved Master Artworks | 10–20 / month |
| Founder quality score | 95–100 / 100 |
| Additional AI budget | 1,000,000–2,000,000 VND / month (default 2,000,000) |
| Technical defects in approved artwork | Zero known |

These are **acceptance targets**, not guaranteed AI outcomes.

## 4. Product lines

Primary (exactly one per artwork): `FAMILY`, `KIDS`, `LIVING_SET`, `SEASONAL`,
`GIFT`, `SIGNATURE`. Secondary tags and overlapping categories are allowed.

## 5. Modules (in scope)

### Module 01: HOMIES Knowledge (Bộ nhớ HOMIES)
- Reference artwork library (original files preserved)
- Positive and negative examples
- Founder aesthetic and commercial evaluations, expert comments
- Expert rules: `PROPOSED` → `CONFIRMED` → `ARCHIVED`, with full version history
- Golden References, style references
- Collection DNA as reference metadata

### Module 02: AI Creative Director (Phát triển ý tưởng): ✅ Phase 02
- Inputs: product line, theme, exact Vietnamese text, product type, creative requirements
- Retrieval of relevant knowledge (metadata-based)
- Concept development → Master Design Brief → image-generation prompt

### Module 03: Premium Artwork Studio (Artwork Studio): ✅ Phase 03 (engine) · ✅ Phase 04 (QC + approval, Bước 6)
- Providers: Manual, OpenAI Image, Gemini Image (+ Mock for testing)
- Modes: `MANUAL`, `SINGLE`, `PREMIUM`; combo plans processed independently; missing artworks tracked
- Candidate comparison (side-by-side, blind), shortlist/reject/archive, hand-off to review
- Targeted refinement and deterministic derivatives (exact text layer, HOMIES signature, crop/pad), immutable version history
- Budget reservation, project operation limit, storage quota, basic technical validation
- Phase 04 (implemented): deterministic technical QC, Vietnamese text and HOMIES signature checks, independent AI
  evaluation (Mock / Manual / OpenAI / Gemini), optional cross-check, founder evaluation, pairwise preference, targeted
  recommendations, bounded quality loop (off by default), server-enforced gate, version-specific approval, collection
  approval, Golden Reference promotion; evaluation feedback in Bộ nhớ HOMIES → Đánh giá artwork

### Module 04: Master Artwork Library (Kho Artwork): ✅ Phase 05
- Library derived from Phase 04 approvals (stable codes HM-<LINE>-nnnn / HM-CB-nnnn), immutable originals reused in place
- Product-line filters with real counts, search, collection / style / tag / date / score / print filters, grid and list
- Detail page with full history; print specifications and print-status workflow (human sample approval)
- Exports: original, preview, production derivative, collection package and **Combo Image Factory** handover manifest
- Roles FOUNDER / EDITOR / VIEWER; backup and restore-drill scripts; operational status in Cài đặt

### Supporting screens
- **Tổng quan** (dashboard): six product lines, expert evaluation count, Golden
  Reference count, approved artwork count, monthly AI budget, actual recorded usage.
  No fabricated business metrics.
- **Cài đặt** (settings): budget, provider pricing, limits, rubric versions,
  supplier print specifications, provider configuration status.

## 6. Brand and artwork rules

- Brand: **HOMIES**
- Default aspect ratio **3:2**; reference size **60 × 40 cm**
- Flat artwork, no mockup, no watermark
- Correct Vietnamese diacritics; exact text match
- Small "HOMIES" text at bottom right
- No added brand slogan or decorative symbols
- Independent text layers for personalised artwork where appropriate; preserve
  artistic typography where possible
- Supplier print specifications are configurable
- Never claim "print-ready" without the configured validation

## 7. Materials

`BALI` = felt / nỉ · `CUU` = plush / lông · `SILICON` = rubber / cao su.
Material-specific commercial images belong to **Combo Image Factory** (out of scope).
This app only hands over approved artwork plus a manifest.

## 8. AI budget control

- Configurable monthly VND budget (default 2,000,000 VND)
- Track per operation: provider, model, operation type, estimated cost before
  execution, recorded actual usage where available, cost status
  (`ESTIMATED` / `ACTUAL`), artwork project ID, generation attempt, month
- Configurable provider pricing; never hardcode assumed API prices
- Default limit: **12 image operations per artwork project** (generation + refinement)
- Budget and retry limits enforced **on the server**
- No uncontrolled automatic generation loops

## 9. Explicitly out of scope for V1.0

- Redis, BullMQ, background job infrastructure
- pgvector, vector search, embeddings retrieval
- Fine-tuning or custom model training, GPU infrastructure
- Microservices
- Enterprise administration modules (multi-tenant, RBAC consoles, audit dashboards)
  unless explicitly approved
- Material-specific commercial / lifestyle images (Combo Image Factory)
- Public internet deployment of the development app
- Sales-data integration beyond manual entry of sales validation

## 10. Open items requiring user input

| Item | Needed by |
|---|---|
| Approved HOMIES Lean Premium UI prototype (file / screenshots / link): **not in repo** | Phase 01 UI |
| Original reference image for HM-EXP-0001 "Dê mang lộc về" | Phase 01 seed attach (user upload) |
| Supplier print specifications (DPI, colour profile, bleed, file format) | Phase 04 adds a configurable DPI check (not configured yet); physical print validation Phase 05 |
| Provider pricing values (OpenAI, Gemini) | Phase 03 |
| API keys (optional; Manual provider works without) | Phase 03 |
| ~~Access-control approach~~ → Supabase Auth + RLS (approved, implemented in Phase 01) | done |
| ~~Founder's Supabase project credentials~~ → configured (SUPPER-APP) | done |
| Apply HOMIES migrations to SUPPER-APP (needs DB access: CLI login or SQL Editor) | live use |
| OpenAI and/or Gemini API key + model + VND prices (optional) | live AI |
| Product-line profiles (style, customer, positioning, restrictions) | better AI context |
