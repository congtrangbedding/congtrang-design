/**
 * V1.4 PT-01.1 — Artwork from the existing Kho Artwork (server). Re-uses the library loader and filter; the approved
 * file is read in place from its bucket (no copy). Metadata shown is what the library already stores.
 */
import { candidateStorage } from "@/lib/storage/supabase";
import type { HomiesClient } from "@/lib/supabase/types";
import { DomainError, assertOk } from "@/modules/knowledge/errors";
import { MASTER_STATUS_LABEL, filterLibrary, loadLibrary } from "@/modules/library/library";

export type ArtworkChoice = {
  id: string;
  code: string;
  title: string;
  status: string;
  statusLabel: string;
  selectable: boolean;
  width: number | null;
  height: number | null;
  /** Stored in the artwork plan (not inferred from pixels). */
  shape: string | null;
  planAspect: string | null;
  thumbUrl: string | null;
};

export async function listArtworkChoices(client: HomiesClient, q: string | null): Promise<ArtworkChoice[]> {
  const items = await loadLibrary(client);
  const { rows } = filterLibrary(items, { q: q?.trim() || undefined, status: "ALL", pageSize: 60 });
  const visible = rows.filter((r) => r.status !== "ARCHIVED");
  const keys = visible.map((r) => r.approval?.version.previewKey).filter((k): k is string => Boolean(k));
  const urls = keys.length ? await candidateStorage(client).signedUrls(keys, 3600) : {};
  return visible.map((r) => ({
    id: r.id,
    code: r.code,
    title: r.title,
    status: r.status,
    statusLabel: MASTER_STATUS_LABEL[r.status] ?? r.status,
    selectable: r.status === "ACTIVE" && Boolean(r.approval),
    width: r.approval?.version.width ?? null,
    height: r.approval?.version.height ?? null,
    shape: r.plan?.shape ?? null,
    planAspect: r.plan?.aspectRatio ?? null,
    thumbUrl: (r.approval?.version.previewKey && urls[r.approval.version.previewKey]) || null,
  }));
}

/** Bytes of the approved file of an ACTIVE Master Artwork, read in place (never copied, never modified). */
export async function loadLibraryArtwork(client: HomiesClient, masterArtworkId: string): Promise<Buffer> {
  const master = assertOk(await client.from("MasterArtwork").select("id, status, currentApprovalId").eq("id", masterArtworkId).maybeSingle());
  if (master.status !== "ACTIVE" || !master.currentApprovalId) throw new DomainError("Artwork này chưa được phê duyệt hoặc đã bị thu hồi.");
  const approval = assertOk(await client.from("ArtworkApproval").select("storageKey, revokedAt").eq("id", master.currentApprovalId).maybeSingle());
  if (approval.revokedAt) throw new DomainError("Phê duyệt của Artwork này đã bị thu hồi.");
  return candidateStorage(client).get(approval.storageKey);
}
