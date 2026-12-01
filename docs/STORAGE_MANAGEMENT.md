# Storage Management

## Buckets (all private; signed URLs only)

| Bucket | Content | Limit | Types | Phase |
|---|---|---|---|---|
| `homies-references` | original reference images (byte-for-byte) | 30 MB | PNG, JPEG, WebP | 01 |
| `homies-previews` | WebP previews of references | 5 MB | WebP | 01 |
| `homies-candidates` | candidate originals + their WebP previews | 30 MB | PNG, JPEG, WebP | 03 |

`homies-approved` is **not** created yet (Phase 04/05 approval workflow).

Policies: members read and upload; uploads are write-once (no update policy, `upsert: false`); members may delete only
objects that no database row references (rollback of a failed upload). Non-members and anonymous users get nothing.
Image binaries are never stored in PostgreSQL. `StorageAdapter` (`src/lib/storage/`) keeps a future move to external storage
possible.

## Quota monitoring (Supabase Free = 1 GB)

- `homies_storage_usage()` returns bytes and objects per HOMIES bucket plus candidate original/preview totals.
- Setting `storageQuotaMb` (default 1024) and warning thresholds `storageWarningPercents` (default 70 / 85 / 95).
- Shown in Artwork Studio (list page and Bước 3) and in Cài đặt → Lưu trữ (per bucket, privacy status, warnings).
- Before a generation job: about 4 MB per candidate is reserved in the estimate. If the quota would be exceeded, the job is
  refused.
- Before every upload (generated, manual or derivative): actual usage + file + preview is checked. Over quota → refused with
  a message. For a paid result this leaves the attempt `RECOVERY_PENDING` with its local safety copy (no new API call).

## Freeing space (explicit only)

Candidate originals are never deleted automatically. Rejected candidates can be **archived** (hidden, kept). To free space:
download the originals you want to keep (Bước 5 → "Tải bản gốc"), then delete them manually as the owner. Remove the
version rows first (the app forbids it: owner-only SQL with a backup), or move to a paid plan or external storage. References
and approved artwork are never deleted.

## Backup

See docs/SUPABASE_DEPLOYMENT.md §7. Include `homies-candidates`:

```bash
pnpm exec supabase storage cp -r ss:///homies-candidates "$D/storage/homies-candidates" --remote
```

`ArtworkVersion.sha256` lets you verify restored files.

## Local safety copies

`.homies-recovery/` (or `HOMIES_RECOVERY_DIR`) holds paid images whose upload failed. Each copy is removed automatically once
it is stored. The folder is git-ignored and contains artwork, so keep it private. On serverless hosts the folder is not
persistent.
