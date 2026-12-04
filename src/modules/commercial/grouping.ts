/**
 * Pure, client-safe: product designs vs. their images (Phase 06 ST-A).
 * Six images may belong to three designs; designs are never inferred from images one-to-one. M08 (ST-C) will compose
 * `collectionEntries` — one entry per design, with its representative image — never one per photograph.
 */
export type GroupingAsset = {
  id: string;
  designId: string | null;
  displayOrder: number;
  createdAt: string;
  archivedAt: string | null;
  supersededAt: string | null;
};
export type GroupingDesign = {
  id: string;
  sampleName: string;
  sampleCode: string | null;
  displayOrder: number;
  representativeAssetId: string | null;
  archivedAt: string | null;
};

export const isActiveAsset = (a: Pick<GroupingAsset, "archivedAt" | "supersededAt">) => !a.archivedAt && !a.supersededAt;

const byOrder = <T extends { displayOrder: number; createdAt?: string }>(a: T, b: T) =>
  a.displayOrder - b.displayOrder || (a.createdAt ?? "").localeCompare(b.createdAt ?? "");

export type DesignGroup<A, D> = { design: D; images: A[]; representative: A | null };

export function groupByDesign<A extends GroupingAsset, D extends GroupingDesign>(designs: D[], assets: A[]) {
  const active = assets.filter(isActiveAsset).sort(byOrder);
  const liveDesigns = designs.filter((d) => !d.archivedAt).sort((a, b) => a.displayOrder - b.displayOrder || a.id.localeCompare(b.id));
  const groups: DesignGroup<A, D>[] = liveDesigns.map((design) => {
    const images = active.filter((a) => a.designId === design.id);
    // The stored representative when still active; otherwise the first image (display only — nothing is written).
    const representative = images.find((a) => a.id === design.representativeAssetId) ?? images[0] ?? null;
    return { design, images, representative };
  });
  const liveIds = new Set(liveDesigns.map((d) => d.id));
  const ungrouped = active.filter((a) => !a.designId || !liveIds.has(a.designId));
  return {
    groups,
    ungrouped,
    stats: {
      designCount: liveDesigns.length,
      imageCount: active.length,
      groupedImageCount: active.length - ungrouped.length,
      ungroupedCount: ungrouped.length,
      designsWithoutImage: groups.filter((g) => g.images.length === 0).length,
    },
  };
}

/** One entry per design that has at least one image, in design order (input for M08 later). */
export function collectionEntries<A extends GroupingAsset, D extends GroupingDesign>(designs: D[], assets: A[]) {
  return groupByDesign(designs, assets)
    .groups.filter((g) => g.representative)
    .map((g) => ({ designId: g.design.id, sampleName: g.design.sampleName, sampleCode: g.design.sampleCode, assetId: g.representative!.id, imageCount: g.images.length }));
}

/** Moves one id up / down in an ordered id list (used by the reorder buttons). */
export function moveId(ids: string[], id: string, delta: -1 | 1): string[] {
  const i = ids.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= ids.length) return ids;
  const out = ids.slice();
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
}

/** Next free sample code like "M01", "M02" … (suggestion only; the user may type any code). */
export function suggestSampleCode(existing: (string | null)[]): string {
  const used = new Set(existing.filter(Boolean).map((c) => c!.toUpperCase()));
  for (let n = 1; n < 1000; n++) {
    const code = `M${String(n).padStart(2, "0")}`;
    if (!used.has(code)) return code;
  }
  return "";
}
