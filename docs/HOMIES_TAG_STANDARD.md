# HOMIES Tag Standard (V1.0.1)

Controlled vocabulary and normalization used by the reference form, the DNA analyzer and retrieval.
Code: `src/modules/dna/tags.ts` (pure, tested in `tests/unit/dna.test.ts`).

## 1. Categories

| Code | Vietnamese label | Initial entries (from the founder's V1.0.1 brief) |
|---|---|---|
| THEME | Chủ đề | tết 2027, tết đinh mùi, tết việt nam, tài lộc, đoàn viên, gia đình, trẻ em, quà tặng, tân gia |
| SEASON | Mùa / dịp | (none yet; add in Cài đặt) |
| CHARACTER | Nhân vật | linh vật dê, gấu, thỏ, mèo |
| MOTIF | Hoạ tiết trang trí | hoa mai, hoa đào, bánh chưng, lì xì, đèn lồng, cầu vồng, cây lá |
| COLOR | Màu sắc | đỏ ấm, đỏ ruby, vàng mai, vàng kim, xanh cổ vịt, kem ngà, xanh sage |
| STYLE | Phong cách | kawaii, chibi, japandi, signature, oriental art deco, scandinavian, botanical, pastel, việt hóa, tối giản |
| PRODUCT | Loại sản phẩm | thảm tết, thảm bếp, thảm cửa, thảm phòng ngủ, thảm khu vui chơi, thảm đơn, combo 2 thảm, combo 3 thảm |
| CHARACTERISTIC | Đặc điểm thiết kế | chữ nghệ thuật, nhân vật đáng yêu, màu sắc nổi bật, bố cục đồng bộ, bố cục tinh tế |
| PERSONALIZATION | Cá nhân hoá | cá nhân hóa, tên bé, tên gia đình |
| RATIO | Tỉ lệ khung hình | 3:2, 3:1, 1:1 |

The brief listed "characters and motifs" together and put the personalization tags under characteristics; they were
split into the matching categories above. The words themselves are unchanged.

Extra entries (`DANH_MỤC: thẻ, thẻ` per line) and synonyms (`từ gốc => thẻ chuẩn`) are configured in
Cài đặt → Phân tích DNA tham chiếu (founder only).

## 2. Normalization (every tag, everywhere)

1. Unicode NFC (decomposed Vietnamese becomes composed; diacritics are kept).
2. Lowercase (Vietnamese locale).
3. Trim, remove a leading `#`, collapse repeated whitespace.
4. Remove duplicates after normalization.
5. Maximum 40 characters per tag, 20 tags per reference (existing limits).

Forms keep the comma-separated format. Known **synonyms** (`con dê → linh vật dê`, `chú dê → linh vật dê`) are applied to
AI suggestions only, so a user's own wording is never silently changed.

## 3. Rules for AI suggestions

- Only tags supported by the image (or confirmed metadata); 8–15 relevant tags is typical; **never padded**; capped at 15.
- At most one PRODUCT tag and three STYLE tags.
- Removed and listed as "Thẻ bị loại" with the reason:
  - combo tags (`combo 2 thảm`, `combo 3 thảm`): combo membership cannot be inferred from one image;
  - any ratio tag from the AI: the ratio tag comes only from the measured pixels (`3:2` when within ±1.5 %);
  - physical-size tags (`60x90`, `cm`, `m²`): pixel dimensions say nothing about physical size.
- Tags outside the vocabulary are kept as suggestions marked **(mới)** and are not pre-selected; they are saved only
  when the user adds them.

## 4. Tag editor

Current tags as removable chips · AI and measured suggestions (click to add, or "Thêm các gợi ý trong từ vựng") ·
vocabulary search (with or without diacritics) filtered by category · custom tags (Enter, or comma-separated text,
which is saved even if not yet turned into chips).
