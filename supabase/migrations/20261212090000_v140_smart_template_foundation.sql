-- HOMIES Phase 06 — Smart Template V1.3 FINAL, step ST-A (foundation & data model). ADDITIVE ONLY.
--
-- Commercial image production without a mandatory Master Artwork:
--   CommercialProject  1 ─ n  ProductDesign (a product design / sample: code, name, order, representative image)
--   CommercialProject  1 ─ n  SourceAsset   (an uploaded or linked image; optionally grouped into a design)
--   MaterialProfile (BALI / CUU / SILICON) 1 ─ n MaterialImage, MaterialClaim, MaterialProfileEvent (history)
-- Six photos may belong to three designs: images and designs are separate rows, never inferred one-to-one.
-- "masterArtworkId" is nullable everywhere; linking a Master Artwork re-uses its approved file (no copy, no fake row).
-- No existing table, column, policy or row is modified. No technical specification is seeded (unknown = NULL).

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
CREATE TABLE "CommercialProject" (
  "id"             TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "collectionName" TEXT NOT NULL CHECK (length(btrim("collectionName")) BETWEEN 1 AND 160),
  "inputMode"      TEXT NOT NULL DEFAULT 'COMMERCIAL' CHECK ("inputMode" IN ('COMMERCIAL', 'ARTWORK')),
  "theme"          TEXT CHECK ("theme" IS NULL OR length("theme") <= 120),
  "materialCodes"  TEXT[] NOT NULL DEFAULT '{}' CHECK ("materialCodes" <@ ARRAY['BALI', 'CUU', 'SILICON']::text[]),
  "productShape"   TEXT CHECK ("productShape" IS NULL OR "productShape" IN ('RECTANGLE', 'SQUARE', 'ROUND', 'OVAL', 'CUSTOM')),
  -- Confirmed by the user only (never estimated from pixels).
  "widthCm"        NUMERIC(7, 1) CHECK ("widthCm" IS NULL OR "widthCm" > 0),
  "heightCm"       NUMERIC(7, 1) CHECK ("heightCm" IS NULL OR "heightCm" > 0),
  "sizeNote"       TEXT CHECK ("sizeNote" IS NULL OR length("sizeNote") <= 300),
  "status"         TEXT NOT NULL DEFAULT 'DRAFT' CHECK ("status" IN ('DRAFT', 'IN_PRODUCTION', 'COMPLETED', 'ARCHIVED')),
  -- Optimistic concurrency token (bumped on every update; used by autosave in ST-D).
  "revision"       INTEGER NOT NULL DEFAULT 1,
  "createdBy"      uuid DEFAULT auth.uid(),
  "createdAt"      timestamptz NOT NULL DEFAULT now(),
  "updatedAt"      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "CommercialProject_updated_idx" ON "CommercialProject" ("updatedAt" DESC);

CREATE TABLE "ProductDesign" (
  "id"                    TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "projectId"             TEXT NOT NULL REFERENCES "CommercialProject" ("id") ON DELETE RESTRICT,
  "sampleCode"            TEXT CHECK ("sampleCode" IS NULL OR "sampleCode" ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$'),
  "sampleName"            TEXT NOT NULL CHECK (length(btrim("sampleName")) BETWEEN 1 AND 120),
  "displayOrder"          INTEGER NOT NULL DEFAULT 0,
  "representativeAssetId" TEXT,
  "masterArtworkId"       TEXT REFERENCES "MasterArtwork" ("id") ON DELETE RESTRICT,
  "archivedAt"            timestamptz,
  "createdBy"             uuid DEFAULT auth.uid(),
  "createdAt"             timestamptz NOT NULL DEFAULT now(),
  "updatedAt"             timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "ProductDesign_project_idx" ON "ProductDesign" ("projectId", "displayOrder");
CREATE UNIQUE INDEX "ProductDesign_code_uq" ON "ProductDesign" ("projectId", upper("sampleCode"))
  WHERE "sampleCode" IS NOT NULL AND "archivedAt" IS NULL;

CREATE TABLE "SourceAsset" (
  "id"               TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "projectId"        TEXT NOT NULL REFERENCES "CommercialProject" ("id") ON DELETE RESTRICT,
  "designId"         TEXT REFERENCES "ProductDesign" ("id") ON DELETE RESTRICT,
  "sourceType"       TEXT NOT NULL CHECK ("sourceType" IN ('ORIGINAL_ARTWORK', 'COMMERCIAL_IMAGE', 'LIFESTYLE_IMAGE', 'PRODUCT_PHOTO',
                       'PRODUCT_MOCKUP', 'MATERIAL_REFERENCE', 'APPROVED_MATERIAL_TRANSFER')),
  -- Where the bytes live: uploads go to the private commercial bucket; a linked Master Artwork re-uses its approved file.
  "storageBucket"    TEXT NOT NULL CHECK ("storageBucket" IN ('homies-commercial', 'homies-candidates')),
  "storageKey"       TEXT NOT NULL,
  "previewKey"       TEXT,
  "thumbKey"         TEXT,
  "originalFilename" TEXT,
  "mimeType"         TEXT NOT NULL CHECK ("mimeType" IN ('image/png', 'image/jpeg', 'image/webp')),
  "width"            INTEGER NOT NULL CHECK ("width" > 0),
  "height"           INTEGER NOT NULL CHECK ("height" > 0),
  "fileSizeBytes"    INTEGER NOT NULL CHECK ("fileSizeBytes" > 0),
  "sha256"           TEXT NOT NULL CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  "materialCode"     TEXT CHECK ("materialCode" IS NULL OR "materialCode" IN ('BALI', 'CUU', 'SILICON')),
  "masterArtworkId"  TEXT REFERENCES "MasterArtwork" ("id") ON DELETE RESTRICT,
  "displayOrder"     INTEGER NOT NULL DEFAULT 0,
  "approvalStatus"   TEXT NOT NULL DEFAULT 'PENDING' CHECK ("approvalStatus" IN ('PENDING', 'APPROVED', 'REJECTED')),
  -- Replacement keeps history: the new row points to the old one, the old one is marked superseded (never deleted).
  "replacesAssetId"  TEXT REFERENCES "SourceAsset" ("id") ON DELETE RESTRICT,
  "supersededAt"     timestamptz,
  "archivedAt"       timestamptz,
  "createdBy"        uuid DEFAULT auth.uid(),
  "createdAt"        timestamptz NOT NULL DEFAULT now(),
  "updatedAt"        timestamptz NOT NULL DEFAULT now(),
  CHECK (("sourceType" = 'ORIGINAL_ARTWORK') OR "masterArtworkId" IS NULL),
  CHECK (("storageBucket" = 'homies-candidates') = ("masterArtworkId" IS NOT NULL))
);
CREATE INDEX "SourceAsset_project_idx" ON "SourceAsset" ("projectId", "displayOrder", "createdAt");
CREATE INDEX "SourceAsset_design_idx" ON "SourceAsset" ("designId");
-- The same file is never added twice to one project (a replacement is a different file).
CREATE UNIQUE INDEX "SourceAsset_project_sha_uq" ON "SourceAsset" ("projectId", "sha256");

ALTER TABLE "ProductDesign" ADD CONSTRAINT "ProductDesign_representativeAssetId_fkey"
  FOREIGN KEY ("representativeAssetId") REFERENCES "SourceAsset" ("id") ON DELETE RESTRICT;

CREATE TABLE "MaterialProfile" (
  "code"               TEXT PRIMARY KEY CHECK ("code" IN ('BALI', 'CUU', 'SILICON')),
  "displayName"        TEXT NOT NULL CHECK (length(btrim("displayName")) BETWEEN 1 AND 80),
  -- Approved content. NULL = unknown (never invented).
  "description"        TEXT,
  "surfaceDescription" TEXT,
  "edgeDescription"    TEXT,
  "backingDescription" TEXT,
  "careInstructions"   TEXT,
  -- Verified sizes only: [{ "label": "60 × 90 cm", "widthCm": 60, "heightCm": 90, "shape": "RECTANGLE" }]
  "availableSizes"     JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof("availableSizes") = 'array'),
  "supportedShapes"    TEXT[] NOT NULL DEFAULT '{}' CHECK ("supportedShapes" <@ ARRAY['RECTANGLE', 'SQUARE', 'ROUND', 'OVAL', 'CUSTOM']::text[]),
  "approvalStatus"     TEXT NOT NULL DEFAULT 'DRAFT' CHECK ("approvalStatus" IN ('DRAFT', 'APPROVED')),
  "approvedBy"         uuid,
  "approvedAt"         timestamptz,
  "revision"           INTEGER NOT NULL DEFAULT 1,
  "updatedBy"          uuid DEFAULT auth.uid(),
  "createdAt"          timestamptz NOT NULL DEFAULT now(),
  "updatedAt"          timestamptz NOT NULL DEFAULT now(),
  CHECK ("approvalStatus" = 'DRAFT' OR ("approvedBy" IS NOT NULL AND "approvedAt" IS NOT NULL))
);

-- Immutable approval / edit history of a material profile (one snapshot per change).
CREATE TABLE "MaterialProfileEvent" (
  "id"           TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "materialCode" TEXT NOT NULL REFERENCES "MaterialProfile" ("code") ON DELETE RESTRICT,
  "action"       TEXT NOT NULL CHECK ("action" IN ('EDITED', 'APPROVED')),
  "revision"     INTEGER NOT NULL,
  "snapshot"     JSONB NOT NULL,
  "actorId"      uuid DEFAULT auth.uid(),
  "createdAt"    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "MaterialProfileEvent_material_idx" ON "MaterialProfileEvent" ("materialCode", "createdAt");

CREATE TABLE "MaterialImage" (
  "id"               TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "materialCode"     TEXT NOT NULL REFERENCES "MaterialProfile" ("code") ON DELETE RESTRICT,
  "category"         TEXT NOT NULL CHECK ("category" IN ('SURFACE', 'EDGE', 'BACKING', 'CURLED_CORNER', 'ANGLED_VIEW', 'CLEANING',
                       'PRODUCT_MOCKUP', 'LIFESTYLE', 'OTHER')),
  "label"            TEXT CHECK ("label" IS NULL OR length("label") <= 120),
  "storageKey"       TEXT NOT NULL,
  "previewKey"       TEXT NOT NULL,
  "thumbKey"         TEXT NOT NULL,
  "originalFilename" TEXT,
  "mimeType"         TEXT NOT NULL CHECK ("mimeType" IN ('image/png', 'image/jpeg', 'image/webp')),
  "width"            INTEGER NOT NULL CHECK ("width" > 0),
  "height"           INTEGER NOT NULL CHECK ("height" > 0),
  "fileSizeBytes"    INTEGER NOT NULL CHECK ("fileSizeBytes" > 0),
  "sha256"           TEXT NOT NULL CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  "approvalStatus"   TEXT NOT NULL DEFAULT 'PENDING' CHECK ("approvalStatus" IN ('PENDING', 'APPROVED', 'REJECTED')),
  "reviewedBy"       uuid,
  "reviewedAt"       timestamptz,
  "archivedAt"       timestamptz,
  "createdBy"        uuid DEFAULT auth.uid(),
  "createdAt"        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "MaterialImage_material_idx" ON "MaterialImage" ("materialCode", "category", "createdAt");
CREATE UNIQUE INDEX "MaterialImage_sha_uq" ON "MaterialImage" ("materialCode", "sha256");

-- Sales copy and technical claims, approved one by one. An approved text never changes: edit = new row.
CREATE TABLE "MaterialClaim" (
  "id"           TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "materialCode" TEXT NOT NULL REFERENCES "MaterialProfile" ("code") ON DELETE RESTRICT,
  "kind"         TEXT NOT NULL CHECK ("kind" IN ('HEADLINE', 'SELLING_POINT', 'TECHNICAL_CLAIM')),
  "text"         TEXT NOT NULL CHECK (length(btrim("text")) BETWEEN 1 AND 500),
  "status"       TEXT NOT NULL DEFAULT 'DRAFT' CHECK ("status" IN ('DRAFT', 'APPROVED', 'ARCHIVED')),
  "approvedBy"   uuid,
  "approvedAt"   timestamptz,
  "createdBy"    uuid DEFAULT auth.uid(),
  "createdAt"    timestamptz NOT NULL DEFAULT now(),
  CHECK ("status" <> 'APPROVED' OR ("approvedBy" IS NOT NULL AND "approvedAt" IS NOT NULL))
);
CREATE INDEX "MaterialClaim_material_idx" ON "MaterialClaim" ("materialCode", "status");

-- ---------------------------------------------------------------------------
-- 2. Guards (SECURITY INVOKER triggers, search_path '')
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.commercial_project_touch() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW."revision" := OLD."revision" + 1;
  NEW."updatedAt" := now();
  NEW."createdBy" := OLD."createdBy";
  NEW."createdAt" := OLD."createdAt";
  RETURN NEW;
END $$;
CREATE TRIGGER "CommercialProject_touch" BEFORE UPDATE ON "CommercialProject"
  FOR EACH ROW EXECUTE FUNCTION public.commercial_project_touch();

-- Design: project fixed; representative must be an active image of this design.
CREATE OR REPLACE FUNCTION public.guard_product_design() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW."projectId" <> OLD."projectId" OR NEW."createdBy" IS DISTINCT FROM OLD."createdBy" THEN
      RAISE EXCEPTION 'Không được chuyển mẫu sang dự án khác.' USING ERRCODE = 'P0001';
    END IF;
    NEW."updatedAt" := now();
  END IF;
  IF NEW."representativeAssetId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public."SourceAsset" a
     WHERE a.id = NEW."representativeAssetId" AND a."designId" = NEW.id
       AND a."archivedAt" IS NULL AND a."supersededAt" IS NULL) THEN
    RAISE EXCEPTION 'Ảnh đại diện phải là một ảnh đang dùng của chính mẫu này.' USING ERRCODE = 'P0001';
  END IF;
  IF NEW."masterArtworkId" IS NOT NULL AND (TG_OP = 'INSERT' OR NEW."masterArtworkId" IS DISTINCT FROM OLD."masterArtworkId")
     AND NOT EXISTS (SELECT 1 FROM public."MasterArtwork" m WHERE m.id = NEW."masterArtworkId" AND m."currentApprovalId" IS NOT NULL) THEN
    RAISE EXCEPTION 'Chỉ liên kết được Master Artwork đã phê duyệt.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "ProductDesign_guard" BEFORE INSERT OR UPDATE ON "ProductDesign"
  FOR EACH ROW EXECUTE FUNCTION public.guard_product_design();

-- Source asset: file fields immutable; design of the same project; a linked Master Artwork must be approved and the
-- file must be exactly its approved file.
CREATE OR REPLACE FUNCTION public.guard_source_asset() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v_key text; v_sha text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW."projectId" <> OLD."projectId" OR NEW."storageBucket" <> OLD."storageBucket" OR NEW."storageKey" <> OLD."storageKey"
       OR NEW."previewKey" IS DISTINCT FROM OLD."previewKey" OR NEW."thumbKey" IS DISTINCT FROM OLD."thumbKey"
       OR NEW."sha256" <> OLD."sha256" OR NEW."width" <> OLD."width" OR NEW."height" <> OLD."height"
       OR NEW."fileSizeBytes" <> OLD."fileSizeBytes" OR NEW."mimeType" <> OLD."mimeType"
       OR NEW."originalFilename" IS DISTINCT FROM OLD."originalFilename"
       OR NEW."masterArtworkId" IS DISTINCT FROM OLD."masterArtworkId"
       OR NEW."replacesAssetId" IS DISTINCT FROM OLD."replacesAssetId"
       OR NEW."createdBy" IS DISTINCT FROM OLD."createdBy" OR NEW."createdAt" <> OLD."createdAt" THEN
      RAISE EXCEPTION 'Tệp ảnh nguồn là bất biến. Hãy dùng "Thay ảnh" để tạo phiên bản mới.' USING ERRCODE = 'P0001';
    END IF;
    IF OLD."supersededAt" IS NOT NULL AND NEW."supersededAt" IS NULL THEN
      RAISE EXCEPTION 'Ảnh đã được thay thế không thể khôi phục làm ảnh hiện hành.' USING ERRCODE = 'P0001';
    END IF;
    NEW."updatedAt" := now();
  END IF;
  IF NEW."designId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public."ProductDesign" d WHERE d.id = NEW."designId" AND d."projectId" = NEW."projectId" AND d."archivedAt" IS NULL) THEN
    RAISE EXCEPTION 'Mẫu sản phẩm không thuộc dự án này.' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW."supersededAt" IS NOT NULL OR NEW."archivedAt" IS NOT NULL THEN
      RAISE EXCEPTION 'Ảnh mới phải ở trạng thái đang dùng.' USING ERRCODE = 'P0001';
    END IF;
    IF NEW."masterArtworkId" IS NOT NULL THEN
      SELECT ap."storageKey", ap.sha256 INTO v_key, v_sha
        FROM public."MasterArtwork" m JOIN public."ArtworkApproval" ap ON ap.id = m."currentApprovalId"
       WHERE m.id = NEW."masterArtworkId";
      IF v_key IS NULL OR v_key <> NEW."storageKey" OR v_sha <> NEW."sha256" THEN
        RAISE EXCEPTION 'Master Artwork chưa được phê duyệt hoặc tệp không khớp bản đã phê duyệt.' USING ERRCODE = 'P0001';
      END IF;
    END IF;
    IF NEW."replacesAssetId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public."SourceAsset" o WHERE o.id = NEW."replacesAssetId" AND o."projectId" = NEW."projectId") THEN
      RAISE EXCEPTION 'Ảnh được thay thế không thuộc dự án này.' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "SourceAsset_guard" BEFORE INSERT OR UPDATE ON "SourceAsset"
  FOR EACH ROW EXECUTE FUNCTION public.guard_source_asset();

-- Keeps the design's representative consistent: cleared when the image leaves the design / is archived / superseded;
-- the first active image of a design without a representative becomes its representative.
CREATE OR REPLACE FUNCTION public.sync_design_representative() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD."designId" IS NOT NULL
     AND (NEW."designId" IS DISTINCT FROM OLD."designId" OR NEW."archivedAt" IS NOT NULL OR NEW."supersededAt" IS NOT NULL) THEN
    UPDATE public."ProductDesign" SET "representativeAssetId" = NULL
     WHERE id = OLD."designId" AND "representativeAssetId" = NEW.id;
  END IF;
  IF NEW."designId" IS NOT NULL AND NEW."archivedAt" IS NULL AND NEW."supersededAt" IS NULL THEN
    UPDATE public."ProductDesign" SET "representativeAssetId" = NEW.id
     WHERE id = NEW."designId" AND "representativeAssetId" IS NULL;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER "SourceAsset_representative" AFTER INSERT OR UPDATE OF "designId", "archivedAt", "supersededAt" ON "SourceAsset"
  FOR EACH ROW EXECUTE FUNCTION public.sync_design_representative();

-- Material profile: any content edit returns an approved profile to DRAFT; every change is logged.
CREATE OR REPLACE FUNCTION public.guard_material_profile() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.code <> OLD.code THEN RAISE EXCEPTION 'Mã chất liệu không được đổi.' USING ERRCODE = 'P0001'; END IF;
  IF (to_jsonb(NEW) - 'approvalStatus' - 'approvedBy' - 'approvedAt' - 'revision' - 'updatedBy' - 'updatedAt')
     IS DISTINCT FROM (to_jsonb(OLD) - 'approvalStatus' - 'approvedBy' - 'approvedAt' - 'revision' - 'updatedBy' - 'updatedAt') THEN
    NEW."approvalStatus" := 'DRAFT';
    NEW."approvedBy" := NULL;
    NEW."approvedAt" := NULL;
  ELSIF NEW."approvalStatus" = 'APPROVED' AND OLD."approvalStatus" <> 'APPROVED' THEN
    IF NOT public.is_app_founder() THEN
      RAISE EXCEPTION 'Chỉ nhà sáng lập được phê duyệt hồ sơ chất liệu.' USING ERRCODE = 'P0001';
    END IF;
    NEW."approvedBy" := auth.uid();
    NEW."approvedAt" := now();
  ELSIF NEW."approvalStatus" = 'APPROVED' THEN
    NEW."approvedBy" := OLD."approvedBy";
    NEW."approvedAt" := OLD."approvedAt";
  ELSE
    NEW."approvedBy" := NULL;
    NEW."approvedAt" := NULL;
  END IF;
  NEW."revision" := OLD."revision" + 1;
  NEW."updatedBy" := auth.uid();
  NEW."updatedAt" := now();
  RETURN NEW;
END $$;
CREATE TRIGGER "MaterialProfile_guard" BEFORE UPDATE ON "MaterialProfile"
  FOR EACH ROW EXECUTE FUNCTION public.guard_material_profile();

CREATE OR REPLACE FUNCTION public.log_material_profile() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  INSERT INTO public."MaterialProfileEvent" ("materialCode", "action", "revision", "snapshot")
  VALUES (NEW.code, CASE WHEN NEW."approvalStatus" = 'APPROVED' AND OLD."approvalStatus" <> 'APPROVED' THEN 'APPROVED' ELSE 'EDITED' END,
          NEW."revision", to_jsonb(NEW));
  RETURN NULL;
END $$;
CREATE TRIGGER "MaterialProfile_log" AFTER UPDATE ON "MaterialProfile"
  FOR EACH ROW EXECUTE FUNCTION public.log_material_profile();

CREATE OR REPLACE FUNCTION public.guard_immutable_event() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'Lịch sử là bất biến.' USING ERRCODE = 'P0001';
END $$;
CREATE TRIGGER "MaterialProfileEvent_immutable" BEFORE UPDATE OR DELETE ON "MaterialProfileEvent"
  FOR EACH ROW EXECUTE FUNCTION public.guard_immutable_event();

-- Material image: file immutable; approval / rejection by the founder only.
CREATE OR REPLACE FUNCTION public.guard_material_image() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."approvalStatus" <> 'PENDING' OR NEW."archivedAt" IS NOT NULL THEN
      RAISE EXCEPTION 'Ảnh chất liệu mới phải chờ duyệt.' USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - 'category' - 'label' - 'approvalStatus' - 'reviewedBy' - 'reviewedAt' - 'archivedAt')
     <> (to_jsonb(OLD) - 'category' - 'label' - 'approvalStatus' - 'reviewedBy' - 'reviewedAt' - 'archivedAt') THEN
    RAISE EXCEPTION 'Tệp ảnh chất liệu gốc là bất biến.' USING ERRCODE = 'P0001';
  END IF;
  IF NEW."approvalStatus" <> OLD."approvalStatus" THEN
    IF NOT public.is_app_founder() THEN
      RAISE EXCEPTION 'Chỉ nhà sáng lập được duyệt ảnh chất liệu.' USING ERRCODE = 'P0001';
    END IF;
    NEW."reviewedBy" := auth.uid();
    NEW."reviewedAt" := now();
  ELSIF NEW."category" <> OLD."category" AND OLD."approvalStatus" = 'APPROVED' THEN
    -- Re-categorising an approved image needs a new review.
    NEW."approvalStatus" := 'PENDING';
    NEW."reviewedBy" := NULL;
    NEW."reviewedAt" := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "MaterialImage_guard" BEFORE INSERT OR UPDATE ON "MaterialImage"
  FOR EACH ROW EXECUTE FUNCTION public.guard_material_image();

-- Material claim: insert as DRAFT; text never changes; DRAFT → APPROVED (founder) → ARCHIVED.
CREATE OR REPLACE FUNCTION public.guard_material_claim() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'DRAFT' THEN RAISE EXCEPTION 'Nội dung mới phải ở trạng thái nháp.' USING ERRCODE = 'P0001'; END IF;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - 'status' - 'approvedBy' - 'approvedAt') <> (to_jsonb(OLD) - 'status' - 'approvedBy' - 'approvedAt') THEN
    RAISE EXCEPTION 'Nội dung đã tạo không sửa được. Hãy tạo nội dung mới.' USING ERRCODE = 'P0001';
  END IF;
  IF NOT ((OLD.status = 'DRAFT' AND NEW.status IN ('APPROVED', 'ARCHIVED')) OR (OLD.status = 'APPROVED' AND NEW.status = 'ARCHIVED')) THEN
    RAISE EXCEPTION 'Chuyển trạng thái nội dung không hợp lệ.' USING ERRCODE = 'P0001';
  END IF;
  IF NEW.status = 'APPROVED' THEN
    IF NOT public.is_app_founder() THEN
      RAISE EXCEPTION 'Chỉ nhà sáng lập được phê duyệt nội dung chất liệu.' USING ERRCODE = 'P0001';
    END IF;
    NEW."approvedBy" := auth.uid();
    NEW."approvedAt" := now();
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "MaterialClaim_guard" BEFORE INSERT OR UPDATE ON "MaterialClaim"
  FOR EACH ROW EXECUTE FUNCTION public.guard_material_claim();

REVOKE ALL ON FUNCTION public.commercial_project_touch() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_product_design() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_source_asset() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_design_representative() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_material_profile() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.log_material_profile() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_immutable_event() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_material_image() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_material_claim() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Write functions (SECURITY INVOKER: RLS applies)
-- ---------------------------------------------------------------------------
-- Replaces an image with a new file: new row inherits design / type / material / order, the old row is superseded
-- (kept for history), the representative pointer follows. Atomic.
CREATE OR REPLACE FUNCTION public.replace_source_asset(p_old_id text, p_image jsonb) RETURNS SETOF "SourceAsset"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE o public."SourceAsset"; v_new text; v_was_rep boolean;
BEGIN
  SELECT * INTO o FROM public."SourceAsset" WHERE id = p_old_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy ảnh nguồn.' USING ERRCODE = 'P0001'; END IF;
  IF o."supersededAt" IS NOT NULL OR o."archivedAt" IS NOT NULL THEN
    RAISE EXCEPTION 'Ảnh này không còn là ảnh hiện hành.' USING ERRCODE = 'P0001';
  END IF;
  IF o."masterArtworkId" IS NOT NULL THEN
    RAISE EXCEPTION 'Ảnh Master Artwork không thay bằng tệp tải lên.' USING ERRCODE = 'P0001';
  END IF;
  v_was_rep := EXISTS (SELECT 1 FROM public."ProductDesign" WHERE id = o."designId" AND "representativeAssetId" = o.id);
  UPDATE public."SourceAsset" SET "supersededAt" = now() WHERE id = o.id;
  INSERT INTO public."SourceAsset" ("projectId", "designId", "sourceType", "storageBucket", "storageKey", "previewKey", "thumbKey",
    "originalFilename", "mimeType", "width", "height", "fileSizeBytes", "sha256", "materialCode", "displayOrder", "replacesAssetId")
  VALUES (o."projectId", o."designId", o."sourceType", 'homies-commercial', p_image->>'storageKey', p_image->>'previewKey',
    p_image->>'thumbKey', p_image->>'originalFilename', p_image->>'mimeType', (p_image->>'width')::integer,
    (p_image->>'height')::integer, (p_image->>'fileSizeBytes')::integer, p_image->>'sha256', o."materialCode", o."displayOrder", o.id)
  RETURNING id INTO v_new;
  IF v_was_rep THEN
    UPDATE public."ProductDesign" SET "representativeAssetId" = v_new WHERE id = o."designId";
  END IF;
  RETURN QUERY SELECT * FROM public."SourceAsset" WHERE id = v_new;
END $$;

-- Archives a design: its images become ungrouped (never deleted).
CREATE OR REPLACE FUNCTION public.archive_product_design(p_id text) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  UPDATE public."ProductDesign" SET "representativeAssetId" = NULL WHERE id = p_id;
  UPDATE public."SourceAsset" SET "designId" = NULL WHERE "designId" = p_id;
  UPDATE public."ProductDesign" SET "archivedAt" = now() WHERE id = p_id AND "archivedAt" IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy mẫu sản phẩm.' USING ERRCODE = 'P0001'; END IF;
END $$;

-- Sets the order of the designs of a project (ids in the wanted order; all active designs must be listed once).
CREATE OR REPLACE FUNCTION public.reorder_product_designs(p_project_id text, p_ids text[]) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_active integer;
BEGIN
  SELECT COUNT(*) INTO v_active FROM public."ProductDesign" WHERE "projectId" = p_project_id AND "archivedAt" IS NULL;
  IF v_active <> COALESCE(array_length(p_ids, 1), 0) OR (SELECT COUNT(DISTINCT x) FROM unnest(p_ids) x) <> v_active
     OR EXISTS (SELECT 1 FROM unnest(p_ids) x WHERE NOT EXISTS (
       SELECT 1 FROM public."ProductDesign" d WHERE d.id = x AND d."projectId" = p_project_id AND d."archivedAt" IS NULL)) THEN
    RAISE EXCEPTION 'Danh sách mẫu không khớp dự án.' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public."ProductDesign" d SET "displayOrder" = o.ord
    FROM (SELECT x AS id, ordinality::integer AS ord FROM unnest(p_ids) WITH ORDINALITY x) o
   WHERE d.id = o.id;
END $$;

REVOKE ALL ON FUNCTION public.replace_source_asset(text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.archive_product_design(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reorder_product_designs(text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.replace_source_asset(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.archive_product_design(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reorder_product_designs(text, text[]) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. RLS: members read; writers (FOUNDER / EDITOR) insert / update; nobody deletes (archive instead)
-- ---------------------------------------------------------------------------
ALTER TABLE "CommercialProject" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ProductDesign" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SourceAsset" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MaterialProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MaterialProfileEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MaterialImage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MaterialClaim" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "members read" ON "CommercialProject" FOR SELECT TO authenticated USING ((SELECT public.is_app_member()));
CREATE POLICY "writers insert" ON "CommercialProject" FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_app_writer()) AND "createdBy" = (SELECT auth.uid()));
CREATE POLICY "writers update" ON "CommercialProject" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_writer())) WITH CHECK ((SELECT public.is_app_writer()));

CREATE POLICY "members read" ON "ProductDesign" FOR SELECT TO authenticated USING ((SELECT public.is_app_member()));
CREATE POLICY "writers insert" ON "ProductDesign" FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_app_writer()) AND "createdBy" = (SELECT auth.uid()));
CREATE POLICY "writers update" ON "ProductDesign" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_writer())) WITH CHECK ((SELECT public.is_app_writer()));

CREATE POLICY "members read" ON "SourceAsset" FOR SELECT TO authenticated USING ((SELECT public.is_app_member()));
CREATE POLICY "writers insert" ON "SourceAsset" FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_app_writer()) AND "createdBy" = (SELECT auth.uid()));
CREATE POLICY "writers update" ON "SourceAsset" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_writer())) WITH CHECK ((SELECT public.is_app_writer()));

CREATE POLICY "members read" ON "MaterialProfile" FOR SELECT TO authenticated USING ((SELECT public.is_app_member()));
CREATE POLICY "writers update" ON "MaterialProfile" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_writer())) WITH CHECK ((SELECT public.is_app_writer()));

CREATE POLICY "members read" ON "MaterialProfileEvent" FOR SELECT TO authenticated USING ((SELECT public.is_app_member()));
CREATE POLICY "writers insert" ON "MaterialProfileEvent" FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_app_writer()) AND "actorId" = (SELECT auth.uid()));

CREATE POLICY "members read" ON "MaterialImage" FOR SELECT TO authenticated USING ((SELECT public.is_app_member()));
CREATE POLICY "writers insert" ON "MaterialImage" FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_app_writer()) AND "createdBy" = (SELECT auth.uid()));
CREATE POLICY "writers update" ON "MaterialImage" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_writer())) WITH CHECK ((SELECT public.is_app_writer()));

CREATE POLICY "members read" ON "MaterialClaim" FOR SELECT TO authenticated USING ((SELECT public.is_app_member()));
CREATE POLICY "writers insert" ON "MaterialClaim" FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_app_writer()) AND "createdBy" = (SELECT auth.uid()));
CREATE POLICY "writers update" ON "MaterialClaim" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_writer())) WITH CHECK ((SELECT public.is_app_writer()));

REVOKE ALL ON "CommercialProject", "ProductDesign", "SourceAsset", "MaterialProfile", "MaterialProfileEvent", "MaterialImage", "MaterialClaim" FROM anon;
REVOKE DELETE, TRUNCATE ON "CommercialProject", "ProductDesign", "SourceAsset", "MaterialProfile", "MaterialProfileEvent", "MaterialImage", "MaterialClaim" FROM authenticated;
REVOKE INSERT ON "MaterialProfile" FROM authenticated;
REVOKE UPDATE ON "MaterialProfileEvent" FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON "CommercialProject", "ProductDesign", "SourceAsset", "MaterialImage", "MaterialClaim" TO authenticated;
GRANT SELECT, UPDATE ON "MaterialProfile" TO authenticated;
GRANT SELECT, INSERT ON "MaterialProfileEvent" TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. Storage: private bucket for commercial source images, material photographs and their WebP previews
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('homies-commercial', 'homies-commercial', false, 31457280, ARRAY['image/png', 'image/jpeg', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY "homies members read commercial" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'homies-commercial' AND (SELECT public.is_app_member()));
CREATE POLICY "homies writers upload commercial" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'homies-commercial' AND (SELECT public.is_app_writer()));
-- Only rollback of an upload that no row references (originals and previews of saved rows can never be deleted).
CREATE POLICY "homies writers remove unreferenced commercial" ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'homies-commercial'
    AND (SELECT public.is_app_writer())
    AND NOT EXISTS (SELECT 1 FROM public."SourceAsset" a WHERE a."storageBucket" = 'homies-commercial'
      AND (a."storageKey" = storage.objects.name OR a."previewKey" = storage.objects.name OR a."thumbKey" = storage.objects.name))
    AND NOT EXISTS (SELECT 1 FROM public."MaterialImage" m
      WHERE m."storageKey" = storage.objects.name OR m."previewKey" = storage.objects.name OR m."thumbKey" = storage.objects.name)
  );

-- ---------------------------------------------------------------------------
-- 6. Identity rows only (no specification, description, claim or image is invented)
-- ---------------------------------------------------------------------------
INSERT INTO "MaterialProfile" ("code", "displayName", "updatedBy") VALUES
  ('BALI', 'Nỉ', NULL),
  ('CUU', 'Lông / Cừu', NULL),
  ('SILICON', 'Cao su', NULL)
ON CONFLICT ("code") DO NOTHING;

-- ---------------------------------------------------------------------------
-- 7. Health: Smart Template foundation present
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
    'buckets', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', b.id, 'public', b.public) ORDER BY b.id), '[]'::jsonb)
      FROM storage.buckets b WHERE b.id IN ('homies-references', 'homies-previews', 'homies-candidates', 'homies-commercial')
    )
  );
$$;
REVOKE ALL ON FUNCTION public.app_health() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_health() TO anon, authenticated;
