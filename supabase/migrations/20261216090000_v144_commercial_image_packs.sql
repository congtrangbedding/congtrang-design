-- HOMIES Phase 06 — Smart Template ST-A.3: Commercial Image Packs V1.0. ADDITIVE ONLY.
--
-- Layer C of the Material Library: finished commercial images (may be AI-made, e.g. designed in ChatGPT) grouped in
-- packs per material and concept, independent of real material photographs (MaterialImage, layer B) and of the
-- approved wording (MaterialContentSection, layer A — referenced by slot code, never copied).
--   CommercialImagePack        a concept of one material (NEUTRAL / CHRISTMAS / TET / CUSTOM), many per material
--   CommercialImagePackVersion versions of a pack; an APPROVED version is immutable (edit = new DRAFT version)
--   CommercialImagePackImage   an uploaded image (original byte-for-byte + previews + optional 800×800 derivative),
--                              automatic QC, manual QC checklist, its own approval
--   CommercialImagePackSlot    F01–F08 of a version → image, optional own wording (approved separately)
--   CommercialProjectImagePack the pack version a commercial project confirmed per material + production mode
-- Approving images / versions never verifies technical claims (MaterialContentSection.technicalVerification stays as is).

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
CREATE TABLE "CommercialImagePack" (
  "id"              TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "materialCode"    TEXT NOT NULL REFERENCES "MaterialProfile" ("code") ON DELETE RESTRICT,
  "themeCode"       TEXT NOT NULL CHECK ("themeCode" IN ('NEUTRAL', 'CHRISTMAS', 'TET', 'CUSTOM')),
  "customTheme"     TEXT CHECK ("customTheme" IS NULL OR length(btrim("customTheme")) BETWEEN 1 AND 80),
  "name"            TEXT NOT NULL CHECK (length(btrim("name")) BETWEEN 1 AND 120),
  "isDefault"       BOOLEAN NOT NULL DEFAULT false,
  "status"          TEXT NOT NULL DEFAULT 'ACTIVE' CHECK ("status" IN ('ACTIVE', 'ARCHIVED')),
  "coverImageId"    TEXT,
  -- Products this pack may be shown for: { "shapes": ["RECTANGLE", …], "note": "…" } (empty = not restricted).
  "compatibility"   JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof("compatibility") = 'object'),
  "duplicatedFromId" TEXT REFERENCES "CommercialImagePack" ("id") ON DELETE RESTRICT,
  "revision"        INTEGER NOT NULL DEFAULT 1,
  "createdBy"       uuid DEFAULT auth.uid(),
  "createdAt"       timestamptz NOT NULL DEFAULT now(),
  "updatedAt"       timestamptz NOT NULL DEFAULT now(),
  CHECK (("themeCode" = 'CUSTOM') = ("customTheme" IS NOT NULL)),
  CHECK ("status" = 'ACTIVE' OR NOT "isDefault")
);
CREATE INDEX "CommercialImagePack_material_idx" ON "CommercialImagePack" ("materialCode", "themeCode", "status");
-- At most one default pack per material.
CREATE UNIQUE INDEX "CommercialImagePack_default_uq" ON "CommercialImagePack" ("materialCode") WHERE "isDefault";

CREATE TABLE "CommercialImagePackVersion" (
  "id"             TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "packId"         TEXT NOT NULL REFERENCES "CommercialImagePack" ("id") ON DELETE RESTRICT,
  "versionNumber"  INTEGER NOT NULL CHECK ("versionNumber" > 0),
  "status"         TEXT NOT NULL DEFAULT 'DRAFT' CHECK ("status" IN ('DRAFT', 'APPROVED', 'SUPERSEDED')),
  "basedOnVersionId" TEXT REFERENCES "CommercialImagePackVersion" ("id") ON DELETE RESTRICT,
  "approvedBy"     uuid,
  "approvedAt"     timestamptz,
  "approvalNote"   TEXT CHECK ("approvalNote" IS NULL OR length("approvalNote") <= 1000),
  "createdBy"      uuid DEFAULT auth.uid(),
  "createdAt"      timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("packId", "versionNumber"),
  CHECK ("status" = 'DRAFT' OR ("approvedBy" IS NOT NULL AND "approvedAt" IS NOT NULL))
);
-- At most one DRAFT per pack (edits always go to that draft).
CREATE UNIQUE INDEX "CommercialImagePackVersion_draft_uq" ON "CommercialImagePackVersion" ("packId") WHERE "status" = 'DRAFT';

CREATE TABLE "CommercialImagePackImage" (
  "id"               TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "packId"           TEXT NOT NULL REFERENCES "CommercialImagePack" ("id") ON DELETE RESTRICT,
  "materialCode"     TEXT NOT NULL REFERENCES "MaterialProfile" ("code") ON DELETE RESTRICT,
  "storageKey"       TEXT NOT NULL,
  "previewKey"       TEXT NOT NULL,
  "thumbKey"         TEXT NOT NULL,
  -- 800 × 800 PNG derived from a square original of another size (original never modified); NULL when not needed.
  "standardKey"      TEXT,
  "originalFilename" TEXT,
  "mimeType"         TEXT NOT NULL CHECK ("mimeType" IN ('image/png', 'image/jpeg', 'image/webp')),
  "width"            INTEGER NOT NULL CHECK ("width" > 0),
  "height"           INTEGER NOT NULL CHECK ("height" > 0),
  "fileSizeBytes"    INTEGER NOT NULL CHECK ("fileSizeBytes" > 0),
  "sha256"           TEXT NOT NULL CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  "detectedSlot"     TEXT CHECK ("detectedSlot" IS NULL OR "detectedSlot" ~ '^F0[1-8]$'),
  "autoQc"           JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof("autoQc") = 'array'),
  -- { "<check>": true | false, …, "note": "…" } — human review, never inferred automatically.
  "manualQc"         JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof("manualQc") = 'object'),
  "manualQcBy"       uuid,
  "manualQcAt"       timestamptz,
  "approvalStatus"   TEXT NOT NULL DEFAULT 'PENDING' CHECK ("approvalStatus" IN ('PENDING', 'APPROVED', 'REJECTED')),
  "reviewedBy"       uuid,
  "reviewedAt"       timestamptz,
  "reviewNote"       TEXT CHECK ("reviewNote" IS NULL OR length("reviewNote") <= 1000),
  "createdBy"        uuid DEFAULT auth.uid(),
  "createdAt"        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "CommercialImagePackImage_pack_idx" ON "CommercialImagePackImage" ("packId", "createdAt");
CREATE INDEX "CommercialImagePackImage_sha_idx" ON "CommercialImagePackImage" ("packId", "sha256");

ALTER TABLE "CommercialImagePack" ADD CONSTRAINT "CommercialImagePack_coverImageId_fkey"
  FOREIGN KEY ("coverImageId") REFERENCES "CommercialImagePackImage" ("id") ON DELETE RESTRICT;

CREATE TABLE "CommercialImagePackSlot" (
  "id"             TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "versionId"      TEXT NOT NULL REFERENCES "CommercialImagePackVersion" ("id") ON DELETE RESTRICT,
  "slotCode"       TEXT NOT NULL CHECK ("slotCode" ~ '^F0[1-8]$'),
  "imageId"        TEXT REFERENCES "CommercialImagePackImage" ("id") ON DELETE RESTRICT,
  -- Wording shown on this image when it differs from Material Library V2.0 (NULL = the library group's wording).
  "copyOverride"   JSONB CHECK ("copyOverride" IS NULL OR jsonb_typeof("copyOverride") = 'object'),
  "copyApproval"   TEXT NOT NULL DEFAULT 'NONE' CHECK ("copyApproval" IN ('NONE', 'DRAFT', 'APPROVED')),
  "copyApprovedBy" uuid,
  "copyApprovedAt" timestamptz,
  "updatedAt"      timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("versionId", "slotCode"),
  CHECK (("copyOverride" IS NULL) = ("copyApproval" = 'NONE')),
  CHECK ("copyApproval" <> 'APPROVED' OR ("copyApprovedBy" IS NOT NULL AND "copyApprovedAt" IS NOT NULL))
);

CREATE TABLE "CommercialProjectImagePack" (
  "id"                TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "projectId"         TEXT NOT NULL REFERENCES "CommercialProject" ("id") ON DELETE RESTRICT,
  "materialCode"      TEXT NOT NULL REFERENCES "MaterialProfile" ("code") ON DELETE RESTRICT,
  "versionId"         TEXT NOT NULL REFERENCES "CommercialImagePackVersion" ("id") ON DELETE RESTRICT,
  "productionMode"    TEXT NOT NULL DEFAULT 'DIRECT_REUSE' CHECK ("productionMode" IN ('DIRECT_REUSE', 'SMART_PATTERN_SYNC')),
  -- Pattern Sync itself is not implemented in ST-A.3: the request is only recorded.
  "patternSyncStatus" TEXT NOT NULL DEFAULT 'NOT_APPLICABLE' CHECK ("patternSyncStatus" IN ('NOT_APPLICABLE', 'NOT_STARTED')),
  "selectionReason"   TEXT CHECK ("selectionReason" IS NULL OR length("selectionReason") <= 300),
  "confirmedBy"       uuid DEFAULT auth.uid(),
  "confirmedAt"       timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("projectId", "materialCode"),
  CHECK (("productionMode" = 'SMART_PATTERN_SYNC') = ("patternSyncStatus" = 'NOT_STARTED'))
);

-- ---------------------------------------------------------------------------
-- 2. Guards (SECURITY INVOKER)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_commercial_image_pack() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW."materialCode" <> OLD."materialCode" OR NEW."createdBy" IS DISTINCT FROM OLD."createdBy" OR NEW."createdAt" <> OLD."createdAt"
       OR NEW."duplicatedFromId" IS DISTINCT FROM OLD."duplicatedFromId" THEN
      RAISE EXCEPTION 'Chất liệu của bộ ảnh không được đổi.' USING ERRCODE = 'P0001';
    END IF;
    NEW.revision := OLD.revision + 1;
    NEW."updatedAt" := now();
  END IF;
  IF NEW."coverImageId" IS NOT NULL AND (TG_OP = 'INSERT' OR NEW."coverImageId" IS DISTINCT FROM OLD."coverImageId") AND NOT EXISTS (
    SELECT 1 FROM public."CommercialImagePackImage" i WHERE i.id = NEW."coverImageId" AND i."packId" = NEW.id) THEN
    RAISE EXCEPTION 'Ảnh đại diện phải là ảnh của chính bộ này.' USING ERRCODE = 'P0001';
  END IF;
  IF NEW."duplicatedFromId" IS NOT NULL AND TG_OP = 'INSERT' AND NOT EXISTS (
    SELECT 1 FROM public."CommercialImagePack" p WHERE p.id = NEW."duplicatedFromId" AND p."materialCode" = NEW."materialCode") THEN
    RAISE EXCEPTION 'Chỉ nhân bản bộ ảnh của cùng chất liệu.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "CommercialImagePack_guard" BEFORE INSERT OR UPDATE ON "CommercialImagePack"
  FOR EACH ROW EXECUTE FUNCTION public.guard_commercial_image_pack();

-- Image: file fields immutable; same material as the pack; manual QC by writers; approval / rejection by the founder,
-- approval only after a complete manual QC with every item checked.
CREATE OR REPLACE FUNCTION public.guard_commercial_pack_image() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v_key text; v_ok boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM public."CommercialImagePack" p WHERE p.id = NEW."packId" AND p."materialCode" = NEW."materialCode") THEN
      RAISE EXCEPTION 'Ảnh phải thuộc đúng chất liệu của bộ ảnh.' USING ERRCODE = 'P0001';
    END IF;
    IF NEW."approvalStatus" <> 'PENDING' OR NEW."manualQc" <> '{}'::jsonb THEN
      RAISE EXCEPTION 'Ảnh mới luôn ở trạng thái chờ duyệt.' USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - 'manualQc' - 'manualQcBy' - 'manualQcAt' - 'approvalStatus' - 'reviewedBy' - 'reviewedAt' - 'reviewNote')
     <> (to_jsonb(OLD) - 'manualQc' - 'manualQcBy' - 'manualQcAt' - 'approvalStatus' - 'reviewedBy' - 'reviewedAt' - 'reviewNote') THEN
    RAISE EXCEPTION 'Tệp ảnh thương mại là bất biến. Hãy nạp ảnh mới để thay thế.' USING ERRCODE = 'P0001';
  END IF;
  IF NEW."manualQc" IS DISTINCT FROM OLD."manualQc" THEN
    IF OLD."approvalStatus" = 'APPROVED' THEN
      RAISE EXCEPTION 'Ảnh đã duyệt: QC thủ công không sửa được. Hãy mở lại duyệt trước.' USING ERRCODE = 'P0001';
    END IF;
    NEW."manualQcBy" := auth.uid(); NEW."manualQcAt" := now();
  ELSE
    NEW."manualQcBy" := OLD."manualQcBy"; NEW."manualQcAt" := OLD."manualQcAt";
  END IF;
  IF NEW."approvalStatus" IS DISTINCT FROM OLD."approvalStatus" THEN
    IF NOT public.is_app_founder() THEN
      RAISE EXCEPTION 'Chỉ nhà sáng lập được duyệt ảnh thương mại.' USING ERRCODE = 'P0001';
    END IF;
    IF OLD."approvalStatus" = 'APPROVED' AND EXISTS (
      SELECT 1 FROM public."CommercialImagePackSlot" s JOIN public."CommercialImagePackVersion" v ON v.id = s."versionId"
       WHERE s."imageId" = NEW.id AND v.status IN ('APPROVED', 'SUPERSEDED')) THEN
      RAISE EXCEPTION 'Ảnh thuộc phiên bản bộ ảnh đã duyệt nên không đổi được trạng thái duyệt.' USING ERRCODE = 'P0001';
    END IF;
    IF NEW."approvalStatus" = 'APPROVED' THEN
      v_ok := true;
      FOREACH v_key IN ARRAY ARRAY['materialAccurate', 'artworkAccurate', 'textAccurate', 'cameraAngle', 'thicknessAccurate',
                                   'logoSafeZone', 'seamlessBackground', 'claimsMatchVerified'] LOOP
        IF COALESCE((NEW."manualQc"->>v_key)::boolean, false) IS NOT TRUE THEN v_ok := false; END IF;
      END LOOP;
      IF NOT v_ok THEN
        RAISE EXCEPTION 'Chưa hoàn tất QC thủ công (đủ 8 tiêu chí đạt) nên chưa duyệt được ảnh.' USING ERRCODE = 'P0001';
      END IF;
      IF EXISTS (SELECT 1 FROM jsonb_array_elements(NEW."autoQc") c WHERE c->>'status' = 'FAIL') THEN
        RAISE EXCEPTION 'Ảnh không đạt QC tự động (định dạng / kích thước) nên không duyệt được.' USING ERRCODE = 'P0001';
      END IF;
    END IF;
    IF NEW."approvalStatus" = 'PENDING' THEN NEW."reviewedBy" := NULL; NEW."reviewedAt" := NULL;
    ELSE NEW."reviewedBy" := auth.uid(); NEW."reviewedAt" := now(); END IF;
  ELSE
    NEW."reviewedBy" := OLD."reviewedBy"; NEW."reviewedAt" := OLD."reviewedAt";
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "CommercialImagePackImage_guard" BEFORE INSERT OR UPDATE ON "CommercialImagePackImage"
  FOR EACH ROW EXECUTE FUNCTION public.guard_commercial_pack_image();

-- Version: DRAFT → APPROVED (founder, complete pack) → SUPERSEDED (when a newer version is approved). Never back.
CREATE OR REPLACE FUNCTION public.guard_commercial_pack_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v_bad int;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'DRAFT' THEN RAISE EXCEPTION 'Phiên bản mới luôn là bản nháp.' USING ERRCODE = 'P0001'; END IF;
    RETURN NEW;
  END IF;
  IF NEW."packId" <> OLD."packId" OR NEW."versionNumber" <> OLD."versionNumber" OR NEW."basedOnVersionId" IS DISTINCT FROM OLD."basedOnVersionId"
     OR NEW."createdAt" <> OLD."createdAt" THEN
    RAISE EXCEPTION 'Thông tin phiên bản không được đổi.' USING ERRCODE = 'P0001';
  END IF;
  IF NEW.status = OLD.status THEN
    NEW."approvedBy" := OLD."approvedBy"; NEW."approvedAt" := OLD."approvedAt"; NEW."approvalNote" := OLD."approvalNote";
    RETURN NEW;
  END IF;
  IF OLD.status = 'DRAFT' AND NEW.status = 'APPROVED' THEN
    IF NOT public.is_app_founder() THEN
      RAISE EXCEPTION 'Chỉ nhà sáng lập được duyệt bộ ảnh.' USING ERRCODE = 'P0001';
    END IF;
    SELECT 8 - COUNT(*) FILTER (WHERE i."approvalStatus" = 'APPROVED' AND (s."copyApproval" IN ('NONE', 'APPROVED')))
      INTO v_bad
      FROM public."CommercialImagePackSlot" s LEFT JOIN public."CommercialImagePackImage" i ON i.id = s."imageId"
     WHERE s."versionId" = NEW.id;
    IF v_bad IS NULL OR v_bad > 0 THEN
      RAISE EXCEPTION 'Bộ ảnh chưa đủ 8 ảnh đã duyệt (và câu chữ riêng đã duyệt) nên chưa duyệt được.' USING ERRCODE = 'P0001';
    END IF;
    NEW."approvedBy" := auth.uid(); NEW."approvedAt" := now();
    RETURN NEW;
  END IF;
  IF OLD.status = 'APPROVED' AND NEW.status = 'SUPERSEDED' THEN
    NEW."approvedBy" := OLD."approvedBy"; NEW."approvedAt" := OLD."approvedAt"; NEW."approvalNote" := OLD."approvalNote";
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Chuyển trạng thái phiên bản không hợp lệ.' USING ERRCODE = 'P0001';
END $$;
CREATE TRIGGER "CommercialImagePackVersion_guard" BEFORE INSERT OR UPDATE ON "CommercialImagePackVersion"
  FOR EACH ROW EXECUTE FUNCTION public.guard_commercial_pack_version();

-- Approving a version supersedes the previously approved one of the same pack.
CREATE OR REPLACE FUNCTION public.supersede_commercial_pack_versions() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'APPROVED' AND OLD.status = 'DRAFT' THEN
    UPDATE public."CommercialImagePackVersion" SET status = 'SUPERSEDED'
     WHERE "packId" = NEW."packId" AND id <> NEW.id AND status = 'APPROVED';
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER "CommercialImagePackVersion_supersede" AFTER UPDATE OF status ON "CommercialImagePackVersion"
  FOR EACH ROW EXECUTE FUNCTION public.supersede_commercial_pack_versions();

-- Slot: only DRAFT versions are editable; the image must belong to the same pack; own wording → DRAFT until the
-- founder approves it.
CREATE OR REPLACE FUNCTION public.guard_commercial_pack_slot() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v_status text; v_pack text;
BEGIN
  SELECT v.status, v."packId" INTO v_status, v_pack FROM public."CommercialImagePackVersion" v WHERE v.id = NEW."versionId";
  IF v_status IS DISTINCT FROM 'DRAFT' THEN
    RAISE EXCEPTION 'Phiên bản đã duyệt không sửa được. Hãy tạo phiên bản mới.' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW."versionId" <> OLD."versionId" OR NEW."slotCode" <> OLD."slotCode") THEN
    RAISE EXCEPTION 'Vị trí ảnh không được đổi.' USING ERRCODE = 'P0001';
  END IF;
  IF NEW."imageId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public."CommercialImagePackImage" i WHERE i.id = NEW."imageId" AND i."packId" = v_pack) THEN
    RAISE EXCEPTION 'Ảnh không thuộc bộ ảnh này.' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'INSERT' OR NEW."copyOverride" IS DISTINCT FROM OLD."copyOverride" THEN
    IF NEW."copyOverride" IS NULL THEN
      NEW."copyApproval" := 'NONE';
    ELSIF TG_OP = 'INSERT' AND NEW."copyApproval" = 'APPROVED' AND NEW."copyApprovedBy" IS NOT NULL AND EXISTS (
        SELECT 1 FROM public."CommercialImagePackSlot" s2 JOIN public."CommercialImagePackVersion" v2 ON v2.id = s2."versionId"
         WHERE v2."packId" = v_pack AND v2.id <> NEW."versionId" AND s2."slotCode" = NEW."slotCode"
           AND s2."copyOverride" = NEW."copyOverride" AND s2."copyApproval" = 'APPROVED') THEN
      NULL; -- carried over from an earlier version of this pack: same wording, same approval
    ELSE
      NEW."copyApproval" := 'DRAFT';
    END IF;
    IF NEW."copyApproval" <> 'APPROVED' THEN NEW."copyApprovedBy" := NULL; NEW."copyApprovedAt" := NULL; END IF;
  ELSIF NEW."copyApproval" IS DISTINCT FROM OLD."copyApproval" THEN
    IF NOT public.is_app_founder() THEN
      RAISE EXCEPTION 'Chỉ nhà sáng lập được duyệt câu chữ riêng của ảnh.' USING ERRCODE = 'P0001';
    END IF;
    IF NEW."copyApproval" = 'APPROVED' THEN NEW."copyApprovedBy" := auth.uid(); NEW."copyApprovedAt" := now();
    ELSIF NEW."copyApproval" = 'DRAFT' THEN NEW."copyApprovedBy" := NULL; NEW."copyApprovedAt" := NULL;
    ELSE RAISE EXCEPTION 'Trạng thái câu chữ không hợp lệ.' USING ERRCODE = 'P0001'; END IF;
  ELSE
    NEW."copyApprovedBy" := OLD."copyApprovedBy"; NEW."copyApprovedAt" := OLD."copyApprovedAt";
  END IF;
  NEW."updatedAt" := now();
  RETURN NEW;
END $$;
CREATE TRIGGER "CommercialImagePackSlot_guard" BEFORE INSERT OR UPDATE ON "CommercialImagePackSlot"
  FOR EACH ROW EXECUTE FUNCTION public.guard_commercial_pack_slot();

CREATE OR REPLACE FUNCTION public.guard_project_image_pack() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public."CommercialImagePackVersion" v JOIN public."CommercialImagePack" p ON p.id = v."packId"
     WHERE v.id = NEW."versionId" AND v.status = 'APPROVED' AND p."materialCode" = NEW."materialCode" AND p.status = 'ACTIVE') THEN
    RAISE EXCEPTION 'Chỉ chọn được phiên bản đã duyệt của bộ ảnh cùng chất liệu.' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public."CommercialProject" c WHERE c.id = NEW."projectId" AND NEW."materialCode" = ANY (c."materialCodes")) THEN
    RAISE EXCEPTION 'Dự án chưa chọn chất liệu này.' USING ERRCODE = 'P0001';
  END IF;
  NEW."confirmedBy" := auth.uid();
  NEW."confirmedAt" := now();
  RETURN NEW;
END $$;
CREATE TRIGGER "CommercialProjectImagePack_guard" BEFORE INSERT OR UPDATE ON "CommercialProjectImagePack"
  FOR EACH ROW EXECUTE FUNCTION public.guard_project_image_pack();

REVOKE ALL ON FUNCTION public.guard_commercial_image_pack() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_commercial_pack_image() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_commercial_pack_version() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.supersede_commercial_pack_versions() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_commercial_pack_slot() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_project_image_pack() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Write functions (SECURITY INVOKER, atomic)
-- ---------------------------------------------------------------------------
-- New pack with version 1 (DRAFT) and its 8 empty slots.
CREATE OR REPLACE FUNCTION public.create_commercial_image_pack(p_material text, p_theme text, p_custom text, p_name text)
RETURNS SETOF "CommercialImagePack"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_pack text; v_version text;
BEGIN
  INSERT INTO public."CommercialImagePack" ("materialCode", "themeCode", "customTheme", "name")
  VALUES (p_material, p_theme, NULLIF(btrim(COALESCE(p_custom, '')), ''), btrim(p_name)) RETURNING id INTO v_pack;
  INSERT INTO public."CommercialImagePackVersion" ("packId", "versionNumber") VALUES (v_pack, 1) RETURNING id INTO v_version;
  INSERT INTO public."CommercialImagePackSlot" ("versionId", "slotCode")
  SELECT v_version, 'F0' || n FROM generate_series(1, 8) n;
  RETURN QUERY SELECT * FROM public."CommercialImagePack" WHERE id = v_pack;
END $$;

-- New DRAFT version from the latest version (slots, images and approved own wording carried over; nothing re-approved).
CREATE OR REPLACE FUNCTION public.new_commercial_pack_version(p_pack text) RETURNS SETOF "CommercialImagePackVersion"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_src public."CommercialImagePackVersion"; v_new text;
BEGIN
  IF EXISTS (SELECT 1 FROM public."CommercialImagePackVersion" WHERE "packId" = p_pack AND status = 'DRAFT') THEN
    RAISE EXCEPTION 'Bộ ảnh đang có bản nháp; hãy tiếp tục chỉnh bản nháp đó.' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_src FROM public."CommercialImagePackVersion" WHERE "packId" = p_pack ORDER BY "versionNumber" DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy bộ ảnh.' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public."CommercialImagePackVersion" ("packId", "versionNumber", "basedOnVersionId")
  VALUES (p_pack, v_src."versionNumber" + 1, v_src.id) RETURNING id INTO v_new;
  INSERT INTO public."CommercialImagePackSlot" ("versionId", "slotCode", "imageId", "copyOverride", "copyApproval", "copyApprovedBy", "copyApprovedAt")
  SELECT v_new, "slotCode", "imageId", "copyOverride", "copyApproval", "copyApprovedBy", "copyApprovedAt"
    FROM public."CommercialImagePackSlot" WHERE "versionId" = v_src.id;
  RETURN QUERY SELECT * FROM public."CommercialImagePackVersion" WHERE id = v_new;
END $$;

-- Duplicate a pack (same material): new pack, version 1 DRAFT, image rows re-created for the new pack with the SAME
-- stored files (no copy) and PENDING review (a new concept is reviewed on its own).
CREATE OR REPLACE FUNCTION public.duplicate_commercial_image_pack(p_pack text, p_name text, p_theme text, p_custom text)
RETURNS SETOF "CommercialImagePack"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_src public."CommercialImagePack"; v_srcver text; v_pack text; v_version text; r record; v_img text;
BEGIN
  SELECT * INTO v_src FROM public."CommercialImagePack" WHERE id = p_pack;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy bộ ảnh.' USING ERRCODE = 'P0001'; END IF;
  SELECT id INTO v_srcver FROM public."CommercialImagePackVersion" WHERE "packId" = p_pack ORDER BY "versionNumber" DESC LIMIT 1;
  INSERT INTO public."CommercialImagePack" ("materialCode", "themeCode", "customTheme", "name", "compatibility", "duplicatedFromId")
  VALUES (v_src."materialCode", p_theme, NULLIF(btrim(COALESCE(p_custom, '')), ''), btrim(p_name), v_src.compatibility, v_src.id) RETURNING id INTO v_pack;
  INSERT INTO public."CommercialImagePackVersion" ("packId", "versionNumber") VALUES (v_pack, 1) RETURNING id INTO v_version;
  FOR r IN SELECT s."slotCode", s."copyOverride", i.* FROM public."CommercialImagePackSlot" s
             LEFT JOIN public."CommercialImagePackImage" i ON i.id = s."imageId" WHERE s."versionId" = v_srcver ORDER BY s."slotCode" LOOP
    v_img := NULL;
    IF r.id IS NOT NULL THEN
      INSERT INTO public."CommercialImagePackImage" ("packId", "materialCode", "storageKey", "previewKey", "thumbKey", "standardKey", "originalFilename",
        "mimeType", "width", "height", "fileSizeBytes", "sha256", "detectedSlot", "autoQc")
      VALUES (v_pack, r."materialCode", r."storageKey", r."previewKey", r."thumbKey", r."standardKey", r."originalFilename",
        r."mimeType", r.width, r.height, r."fileSizeBytes", r.sha256, r."detectedSlot", r."autoQc") RETURNING id INTO v_img;
    END IF;
    INSERT INTO public."CommercialImagePackSlot" ("versionId", "slotCode", "imageId", "copyOverride")
    VALUES (v_version, r."slotCode", v_img, r."copyOverride");
  END LOOP;
  RETURN QUERY SELECT * FROM public."CommercialImagePack" WHERE id = v_pack;
END $$;

-- Mark a pack as the material's default (clears the previous default atomically).
CREATE OR REPLACE FUNCTION public.set_default_commercial_image_pack(p_pack text) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_material text;
BEGIN
  SELECT "materialCode" INTO v_material FROM public."CommercialImagePack" WHERE id = p_pack AND status = 'ACTIVE';
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy bộ ảnh đang dùng.' USING ERRCODE = 'P0001'; END IF;
  UPDATE public."CommercialImagePack" SET "isDefault" = false WHERE "materialCode" = v_material AND "isDefault" AND id <> p_pack;
  UPDATE public."CommercialImagePack" SET "isDefault" = true WHERE id = p_pack;
END $$;

REVOKE ALL ON FUNCTION public.create_commercial_image_pack(text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.new_commercial_pack_version(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.duplicate_commercial_image_pack(text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_default_commercial_image_pack(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_commercial_image_pack(text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.new_commercial_pack_version(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.duplicate_commercial_image_pack(text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_default_commercial_image_pack(text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. RLS: members read; writers write; nobody deletes (archive instead)
-- ---------------------------------------------------------------------------
ALTER TABLE "CommercialImagePack" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CommercialImagePackVersion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CommercialImagePackImage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CommercialImagePackSlot" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CommercialProjectImagePack" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "members read" ON "CommercialImagePack" FOR SELECT TO authenticated USING ((SELECT public.is_app_member()));
CREATE POLICY "writers insert" ON "CommercialImagePack" FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_app_writer()) AND "createdBy" = (SELECT auth.uid()));
CREATE POLICY "writers update" ON "CommercialImagePack" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_writer())) WITH CHECK ((SELECT public.is_app_writer()));
CREATE POLICY "members read" ON "CommercialImagePackVersion" FOR SELECT TO authenticated USING ((SELECT public.is_app_member()));
CREATE POLICY "writers insert" ON "CommercialImagePackVersion" FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_app_writer()) AND "createdBy" = (SELECT auth.uid()));
CREATE POLICY "writers update" ON "CommercialImagePackVersion" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_writer())) WITH CHECK ((SELECT public.is_app_writer()));
CREATE POLICY "members read" ON "CommercialImagePackImage" FOR SELECT TO authenticated USING ((SELECT public.is_app_member()));
CREATE POLICY "writers insert" ON "CommercialImagePackImage" FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_app_writer()) AND "createdBy" = (SELECT auth.uid()));
CREATE POLICY "writers update" ON "CommercialImagePackImage" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_writer())) WITH CHECK ((SELECT public.is_app_writer()));
CREATE POLICY "members read" ON "CommercialImagePackSlot" FOR SELECT TO authenticated USING ((SELECT public.is_app_member()));
CREATE POLICY "writers insert" ON "CommercialImagePackSlot" FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_app_writer()));
CREATE POLICY "writers update" ON "CommercialImagePackSlot" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_writer())) WITH CHECK ((SELECT public.is_app_writer()));
CREATE POLICY "members read" ON "CommercialProjectImagePack" FOR SELECT TO authenticated USING ((SELECT public.is_app_member()));
CREATE POLICY "writers insert" ON "CommercialProjectImagePack" FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_app_writer()));
CREATE POLICY "writers update" ON "CommercialProjectImagePack" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_writer())) WITH CHECK ((SELECT public.is_app_writer()));

REVOKE ALL ON "CommercialImagePack", "CommercialImagePackVersion", "CommercialImagePackImage", "CommercialImagePackSlot", "CommercialProjectImagePack" FROM anon;
REVOKE DELETE, TRUNCATE ON "CommercialImagePack", "CommercialImagePackVersion", "CommercialImagePackImage", "CommercialImagePackSlot", "CommercialProjectImagePack" FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON "CommercialImagePack", "CommercialImagePackVersion", "CommercialImagePackImage", "CommercialImagePackSlot", "CommercialProjectImagePack" TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. Storage: pack images live in the existing private bucket; referenced pack files can never be removed.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "homies writers remove unreferenced commercial" ON storage.objects;
CREATE POLICY "homies writers remove unreferenced commercial" ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'homies-commercial'
    AND (SELECT public.is_app_writer())
    AND NOT EXISTS (SELECT 1 FROM public."SourceAsset" a WHERE a."storageBucket" = 'homies-commercial'
      AND (a."storageKey" = storage.objects.name OR a."previewKey" = storage.objects.name OR a."thumbKey" = storage.objects.name))
    AND NOT EXISTS (SELECT 1 FROM public."MaterialImage" m
      WHERE m."storageKey" = storage.objects.name OR m."previewKey" = storage.objects.name OR m."thumbKey" = storage.objects.name)
    AND NOT EXISTS (SELECT 1 FROM public."CommercialImagePackImage" c
      WHERE c."storageKey" = storage.objects.name OR c."previewKey" = storage.objects.name OR c."thumbKey" = storage.objects.name
         OR c."standardKey" = storage.objects.name)
  );

-- ---------------------------------------------------------------------------
-- 6. Health: "smartTemplateA3"
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.app_health() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'database', true,
    'productLines', (SELECT COUNT(*) FROM public."ProductLine"),
    'rlsEnabled', (
      SELECT bool_and(c.relrowsecurity) FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r'
    ),
    'phase02', (SELECT COUNT(*) = 10 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname IN ('EvaluationRubric', 'DesignProject', 'CreativeContextSnapshot',
                  'AiUsageLog', 'CreativeRun', 'CreativeConcept', 'DesignBrief', 'ArtworkPlan', 'GenerationPrompt', 'RuleProposal')),
    'phase03', (SELECT COUNT(*) = 8 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname IN ('ArtworkContextConfirmation', 'ArtworkGenerationJob', 'ArtworkCandidate',
                  'ArtworkGenerationAttempt', 'ArtworkRefinementRequest', 'ArtworkVersion', 'ArtworkSelectionEvent', 'ArtworkTechnicalCheck')),
    'phase04', (SELECT COUNT(*) = 9 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname IN ('ArtworkQcReport', 'ArtworkHumanCheck', 'ArtworkAiEvaluation',
                  'FounderArtworkEvaluation', 'ArtworkPairwisePreference', 'QualityLoopRun', 'ArtworkApproval', 'CollectionApproval',
                  'GoldenPromotion')),
    'phase05', (SELECT COUNT(*) = 4 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname IN ('MasterCollection', 'MasterArtwork', 'MasterArtworkEvent', 'ArtworkExportEvent')),
    'dnaAnalyzer', (SELECT COUNT(*) = 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname = 'ReferenceArtworkAnalysis'),
    'phase051', (SELECT COUNT(*) = 2 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname IN ('ReferenceRegionDetection', 'ReferenceNormalization')),
    'v110', (SELECT COUNT(*) = 3 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'ReferenceArtworkAnalysis'
                  AND column_name IN ('analysisMode', 'smartTotal', 'rubricVersion')),
    'v120', (SELECT COUNT(*) = 2 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname IN ('CreativeOption', 'CreativeAutoBrief'))
            AND (SELECT COUNT(*) = 2 FROM information_schema.columns WHERE table_schema = 'public'
                AND ((table_name = 'ReferenceNormalization' AND column_name = 'productShape') OR (table_name = 'DesignProject' AND column_name = 'briefSelections'))),
    'v130', (SELECT COUNT(*) = 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname = 'CoreRuleVersion')
            AND EXISTS (SELECT 1 FROM public."CoreRuleVersion" WHERE version = 'V3.0' AND status = 'ACTIVE'),
    'v135', EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conname = 'ReferenceNormalization_method_check'
                AND pg_catalog.pg_get_constraintdef(oid) LIKE '%ELLIPSE_RECTIFY%'),
    'smartTemplateA', (SELECT COUNT(*) = 7 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname IN ('CommercialProject', 'ProductDesign', 'SourceAsset', 'MaterialProfile',
                  'MaterialProfileEvent', 'MaterialImage', 'MaterialClaim'))
            AND (SELECT COUNT(*) = 3 FROM public."MaterialProfile"),
    'smartTemplateA1', (SELECT COUNT(*) = 2 FROM information_schema.columns WHERE table_schema = 'public'
                AND ((table_name = 'CommercialProject' AND column_name = 'sizes') OR (table_name = 'MaterialClaim' AND column_name = 'section'))),
    'smartTemplateA2', (SELECT COUNT(*) = 3 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname IN ('MaterialContentSection', 'MaterialSpecification', 'MaterialContentEvent'))
            AND (SELECT COUNT(*) = 24 FROM public."MaterialContentSection"),
    'smartTemplateA3', (SELECT COUNT(*) = 5 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname IN ('CommercialImagePack', 'CommercialImagePackVersion', 'CommercialImagePackImage',
                  'CommercialImagePackSlot', 'CommercialProjectImagePack')),
    'buckets', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', b.id, 'public', b.public) ORDER BY b.id), '[]'::jsonb)
      FROM storage.buckets b WHERE b.id IN ('homies-references', 'homies-previews', 'homies-candidates', 'homies-commercial')
    )
  );
$$;
REVOKE ALL ON FUNCTION public.app_health() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_health() TO anon, authenticated;
