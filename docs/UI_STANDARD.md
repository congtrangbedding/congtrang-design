# UI Standard — HOMIES Lean Premium

> The approved HOMIES Lean Premium prototype is the source of truth. **It is not yet
> in this repository.** Until it is provided, this document defines the baseline;
> it will be reconciled with the prototype at the start of Phase 01.

## Principles

- Desktop-first, responsive down to tablet and mobile (sidebar collapses to a drawer).
- **Vietnamese interface** for all labels, messages, empty states and errors.
  Domain codes (`SEASONAL`, `HM-EXP-0001`) may appear as identifiers.
- Minimal clutter. Artwork is the hero: large previews, plenty of space.
- Simple, explicit approval actions. Destructive or costly actions require confirmation.

## Navigation: exactly seven items

| # | Label | Route (proposed) |
|---|---|---|
| 1 | Tổng quan | `/` |
| 2 | Bộ nhớ HOMIES | `/bo-nho` |
| 3 | Phát triển ý tưởng | `/y-tuong` |
| 4 | Artwork Studio | `/studio` |
| 5 | Kho Artwork | `/kho` |
| 6 | Smart Template | `/smart-template` (approved 2026-12-04, Phase 06) |
| 7 | Cài đặt | `/cai-dat` |

No additional top-level items without explicit approval. Smart Template sub-pages are internal tabs (Sản xuất bộ ảnh,
Bộ sưu tập, Thư viện chất liệu, Học phong cách, Master Template, Kho ảnh thương mại), never sidebar items.

## Visual tokens (baseline, to be matched to prototype)

| Token | Use | Baseline value |
|---|---|---|
| `--sidebar` | Sidebar background | Dark forest green `#1F3A2E` |
| `--sidebar-foreground` | Sidebar text | Cream `#F4EFE6` |
| `--sidebar-accent` | Active nav item | `#2E5242` |
| `--background` | App background | Neutral cream `#F7F3EC` |
| `--card` | Content cards | White `#FFFFFF` |
| `--foreground` | Primary text | `#1C1C1A` |
| `--muted-foreground` | Secondary text | `#6B6860` |
| `--primary` | Primary actions | Forest green `#2F5D46` |
| `--success` / `--warning` / `--destructive` | QC states | green / amber / red |
| Radius | Cards and buttons | 12px cards, 8px controls |

Typography: a clean sans-serif with full Vietnamese glyph support (e.g. *Be Vietnam Pro*
or *Inter* with Vietnamese subset). Clear hierarchy: page title, section title, body,
caption. Never render text in a font that drops diacritics.

## Components (shadcn/ui based)

- App shell: fixed sidebar (logo "HOMIES", seven items), top bar with page title.
- Cards: white, subtle border, generous padding.
- Artwork preview: large, true aspect ratio (default 3:2), click to zoom, never cropped
  silently. Show dimensions and version label.
- Candidate comparison: side-by-side grid (2–6), same scale, selectable.
- Score display: AI scores and founder scores shown **separately and labelled**;
  a missing score shows "Chưa có", never a placeholder number.
- Status badges: `PENDING` (Chờ), `PASSED` (Đạt), `FAILED` (Không đạt),
  `PROPOSED` (Đề xuất), `CONFIRMED` (Đã xác nhận).
- Budget meter: monthly budget vs recorded usage (estimated vs actual distinguished).
- Approval bar: clear "Phê duyệt" / "Từ chối" actions, disabled with a reason when
  technical QC fails.

## Dashboard (Tổng quan)

Shows only real data: six product lines (with counts), expert evaluation count,
Golden Reference count, approved artwork count, monthly AI budget, actual recorded
usage. Empty states instead of invented numbers.

## Accessibility

WCAG 2.1 AA contrast, keyboard navigable, visible focus, alt text for artwork
(title + product line), labelled form fields.
