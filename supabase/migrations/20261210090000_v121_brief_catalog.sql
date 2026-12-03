-- HOMIES Phase 05.2 refinement (Lean Premium V1.2.1): richer Smart Creative Brief catalog.
--
-- ADDITIVE ONLY: new SYSTEM options (business objectives, customer groups, theme styles, character / motif groups),
-- inserted with ON CONFLICT DO NOTHING; existing rows only RECEIVE a missing "group" / "defaultLanguage" attribute key
-- (never replaced, never for user-created options). These are creative suggestions, not verified segments or trends.

INSERT INTO "CreativeOption" ("category","key","nameVi","description","productLines","relatedThemes","relatedStyles","tags","attributes","sortOrder") VALUES
('DESIGN_OBJECTIVE','phat-trien-mau-chu-luc','Phát triển mẫu chủ lực','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,-20),
('DESIGN_OBJECTIVE','khai-thac-xu-huong-va-mua-vu','Khai thác xu hướng và mùa vụ','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,-19),
('DESIGN_OBJECTIVE','tang-suc-hut-anh-dai-dien-tmdt','Tăng sức hút ảnh đại diện TMĐT','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,-18),
('DESIGN_OBJECTIVE','tao-su-khac-biet-voi-doi-thu','Tạo sự khác biệt với đối thủ','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,-17),
('DESIGN_OBJECTIVE','phat-trien-san-pham-cao-cap','Phát triển sản phẩm cao cấp','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,-16),
('DESIGN_OBJECTIVE','tang-gia-tri-don-hang-bang-combo','Tăng giá trị đơn hàng bằng combo','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,-15),
('DESIGN_OBJECTIVE','mo-rong-bo-suu-tap','Mở rộng bộ sưu tập','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,-14),
('DESIGN_OBJECTIVE','phat-trien-san-pham-ca-nhan-hoa','Phát triển sản phẩm cá nhân hóa','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,-13),
('DESIGN_OBJECTIVE','kham-pha-huong-thiet-ke-moi','Khám phá hướng thiết kế mới','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,-12),
('TARGET_CUSTOMER','gia-dinh-co-con-nho','Gia đình có con nhỏ','',ARRAY['FAMILY','KIDS','SEASONAL']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"group": "FAMILY"}'::jsonb,20),
('TARGET_CUSTOMER','gia-dinh-truyen-thong','Gia đình truyền thống','',ARRAY['FAMILY','SEASONAL']::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"group": "FAMILY"}'::jsonb,21),
('TARGET_CUSTOMER','nguoi-yeu-thich-giang-sinh','Người yêu thích Giáng sinh','',ARRAY['SEASONAL']::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{"group": "LIFESTYLE"}'::jsonb,22),
('TARGET_CUSTOMER','khach-yeu-thich-san-pham-cao-cap','Khách yêu thích sản phẩm cao cấp','',ARRAY['SEASONAL','SIGNATURE','LIVING_SET','GIFT']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"group": "SEGMENT"}'::jsonb,23),
('TARGET_CUSTOMER','nguoi-yeu-van-hoa-viet-nam','Người yêu văn hóa Việt Nam','',ARRAY['SEASONAL','SIGNATURE']::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"group": "LIFESTYLE"}'::jsonb,24),
('TARGET_CUSTOMER','khach-trang-tri-tet','Khách trang trí Tết','',ARRAY['SEASONAL']::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"group": "NEED"}'::jsonb,25),
('TARGET_CUSTOMER','nguoi-mua-qua-bieu','Người mua quà biếu','',ARRAY['SEASONAL','GIFT']::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"group": "NEED"}'::jsonb,26),
('TARGET_CUSTOMER','khach-thich-linh-vat-de-thuong','Khách thích linh vật dễ thương','',ARRAY['SEASONAL','KIDS']::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"group": "LIFESTYLE"}'::jsonb,27),
('TARGET_CUSTOMER','khach-mua-combo-trang-tri','Khách mua combo trang trí','',ARRAY['SEASONAL','LIVING_SET']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"group": "NEED"}'::jsonb,28),
('TARGET_CUSTOMER','phu-huynh-co-be-0-3-tuoi','Phụ huynh có bé 0–3 tuổi','',ARRAY['KIDS']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"group": "AGE"}'::jsonb,29),
('TARGET_CUSTOMER','phu-huynh-co-be-4-6-tuoi','Phụ huynh có bé 4–6 tuổi','',ARRAY['KIDS']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"group": "AGE"}'::jsonb,30),
('TARGET_CUSTOMER','phu-huynh-co-be-7-10-tuoi','Phụ huynh có bé 7–10 tuổi','',ARRAY['KIDS']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"group": "AGE"}'::jsonb,31),
('TARGET_CUSTOMER','khach-trang-tri-phong-be','Khách trang trí phòng bé','',ARRAY['KIDS']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"group": "NEED"}'::jsonb,32),
('TARGET_CUSTOMER','khach-thich-ca-nhan-hoa-ten','Khách thích cá nhân hóa tên','',ARRAY['KIDS','FAMILY','GIFT']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"group": "NEED"}'::jsonb,33),
('TARGET_CUSTOMER','nguoi-mua-qua-cho-be','Người mua quà cho bé','',ARRAY['KIDS','GIFT']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"group": "NEED"}'::jsonb,34),
('TARGET_CUSTOMER','vo-chong-moi-cuoi','Vợ chồng mới cưới','',ARRAY['GIFT','FAMILY','LIVING_SET']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"group": "FAMILY"}'::jsonb,35),
('TARGET_CUSTOMER','nguoi-tre-18-25-tuoi','Người trẻ 18–25 tuổi','',ARRAY['LIVING_SET','GIFT']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"group": "AGE"}'::jsonb,36),
('TARGET_CUSTOMER','nguoi-25-40-tuoi','Người 25–40 tuổi','',ARRAY['FAMILY','LIVING_SET','SEASONAL','SIGNATURE']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"group": "AGE"}'::jsonb,37),
('DESIGN_STYLE','christmas-tartan','Christmas Tartan','Kẻ caro tartan, ấm cúng.',ARRAY['SEASONAL']::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#9E1B32", "#1F4E3D", "#F2C14E", "#FFFFFF"]}'::jsonb,30),
('DESIGN_STYLE','winter-wonderland','Winter Wonderland','Mùa đông tuyết trắng, xanh băng.',ARRAY['SEASONAL']::text[],ARRAY['giang-sinh','chu-de-mua-dong']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#DCEBF5", "#9EC5E2", "#FFFFFF", "#5B7DA6"]}'::jsonb,31),
('DESIGN_STYLE','minimal-christmas','Minimal Christmas','Giáng sinh tối giản, ít chi tiết.',ARRAY['SEASONAL','LIVING_SET']::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#FFFFFF", "#B3121B", "#2F4F4F", "#E8E1D9"]}'::jsonb,32),
('DESIGN_STYLE','luxury-christmas','Luxury Christmas','Giáng sinh sang trọng, vàng ánh kim.',ARRAY['SEASONAL','SIGNATURE']::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#3B0A0F", "#C9A227", "#0B3D2E", "#F5E6C8"]}'::jsonb,33),
('DESIGN_STYLE','kawaii-viet-hoa','Kawaii Việt hóa','Nhân vật dễ thương phong cách Việt.',ARRAY['SEASONAL','KIDS']::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#E63946", "#FFD166", "#FFF1D0", "#F4A6A6"]}'::jsonb,34),
('DESIGN_STYLE','modern-tet','Modern Tết','Tết hiện đại, bố cục gọn.',ARRAY['SEASONAL']::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#D62828", "#F6BD60", "#FFFFFF", "#1D3557"]}'::jsonb,35),
('DESIGN_STYLE','minimal-luxury','Minimal Luxury','Tối giản sang trọng.',ARRAY['SEASONAL','GIFT','SIGNATURE']::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#111111", "#C9A227", "#F4EBD0", "#8C1C13"]}'::jsonb,36),
('DESIGN_STYLE','traditional-illustration','Traditional Illustration','Minh họa truyền thống.',ARRAY['SEASONAL']::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#8C1C13", "#E4B363", "#2E4057", "#F6E8D6"]}'::jsonb,37),
('DESIGN_STYLE','contemporary-vietnamese-art','Contemporary Vietnamese Art','Mỹ thuật Việt đương đại.',ARRAY['SEASONAL','SIGNATURE']::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#264653", "#E76F51", "#F4A261", "#E9C46A"]}'::jsonb,38),
('DESIGN_STYLE','scandinavian','Scandinavian','Bắc Âu, sáng, nhiều khoảng trắng.',ARRAY['FAMILY','LIVING_SET']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"hex": ["#FFFFFF", "#D9CBB0", "#8B1E2D", "#2F4F4F"]}'::jsonb,39),
('DESIGN_STYLE','modern-minimalism','Modern Minimalism','Tối giản hiện đại.',ARRAY['FAMILY','LIVING_SET']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"hex": ["#F5F5F5", "#BDBDBD", "#424242", "#C9B79C"]}'::jsonb,40),
('DESIGN_STYLE','cozy-home','Cozy Home','Ấm cúng, thân thiện.',ARRAY['FAMILY']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"hex": ["#E07A5F", "#F2CC8F", "#81B29A", "#F4F1DE"]}'::jsonb,41),
('DESIGN_STYLE','kawaii-family','Kawaii Family','Gia đình dễ thương.',ARRAY['FAMILY']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"hex": ["#FFD6E0", "#C1E1C1", "#FFF5BA", "#A0C4FF"]}'::jsonb,42),
('DESIGN_STYLE','kawaii-kids','Kawaii Kids','Dễ thương cho bé.',ARRAY['KIDS']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"hex": ["#FFD6E0", "#C1E1C1", "#FFF5BA", "#A0C4FF"]}'::jsonb,43),
('DESIGN_STYLE','pastel-illustration','Pastel Illustration','Minh họa pastel nhẹ nhàng.',ARRAY['KIDS']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"hex": ["#FDE2E4", "#E2ECE9", "#BEE1E6", "#FFF1E6"]}'::jsonb,44),
('DESIGN_STYLE','scandinavian-kids','Scandinavian Kids','Bắc Âu cho phòng bé.',ARRAY['KIDS']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"hex": ["#FFFFFF", "#F2C6C2", "#A8C3B8", "#3D405B"]}'::jsonb,45),
('DESIGN_STYLE','storybook','Storybook','Như sách truyện tranh.',ARRAY['KIDS']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"hex": ["#F7E1AE", "#A3C4BC", "#E07A5F", "#3D405B"]}'::jsonb,46),
('DESIGN_STYLE','adventure-kids','Adventure Kids','Phiêu lưu, khám phá.',ARRAY['KIDS']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"hex": ["#2A9D8F", "#E9C46A", "#F4A261", "#264653"]}'::jsonb,47),
('DESIGN_STYLE','cute-animal-illustration','Cute Animal Illustration','Minh họa động vật dễ thương.',ARRAY['KIDS','FAMILY']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"hex": ["#F6BD60", "#84A59D", "#F28482", "#F7EDE2"]}'::jsonb,48),
('DESIGN_STYLE','elegant-gift','Elegant Gift','Thanh lịch cho quà tặng.',ARRAY['GIFT']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"hex": ["#F5E6C8", "#C9A227", "#7A0C12", "#FFFFFF"]}'::jsonb,49),
('DESIGN_STYLE','romantic','Romantic','Lãng mạn, nhẹ nhàng.',ARRAY['GIFT']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"hex": ["#F4ACB7", "#FFE5D9", "#9D8189", "#FFFFFF"]}'::jsonb,50),
('DESIGN_STYLE','handcrafted-illustration','Handcrafted Illustration','Minh họa thủ công.',ARRAY['GIFT','FAMILY']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"hex": ["#B5838D", "#E5989B", "#FFCDB2", "#6D6875"]}'::jsonb,51),
('DESIGN_STYLE','modern-botanical','Modern Botanical','Lá cây hiện đại, xanh trầm.',ARRAY['FAMILY','LIVING_SET','SIGNATURE']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"hex": ["#2D6A4F", "#95D5B2", "#F1FAEE", "#1B4332"]}'::jsonb,52),
('DESIGN_STYLE','japandi-living','Japandi Living','Japandi cho không gian sống.',ARRAY['LIVING_SET']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"hex": ["#E8E1D9", "#A79E8B", "#5F6F52", "#2F2F2F"]}'::jsonb,53),
('DESIGN_STYLE','scandinavian-home','Scandinavian Home','Bắc Âu cho phòng khách.',ARRAY['LIVING_SET']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"hex": ["#FFFFFF", "#D9CBB0", "#8B1E2D", "#2F4F4F"]}'::jsonb,54),
('DESIGN_STYLE','contemporary-geometry','Contemporary Geometry','Hình học đương đại.',ARRAY['LIVING_SET','SIGNATURE']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"hex": ["#003049", "#D62828", "#F77F00", "#EAE2B7"]}'::jsonb,55),
('DESIGN_STYLE','signature-kitchen','Signature Kitchen','Thảm bếp đặc trưng.',ARRAY['LIVING_SET']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"hex": ["#F4F1DE", "#E07A5F", "#3D405B", "#81B29A"]}'::jsonb,56),
('DESIGN_STYLE','oriental-art-deco','Oriental Art Deco','Art Deco kết hợp hoạ tiết Á Đông.',ARRAY['SIGNATURE','SEASONAL']::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#0B3D2E", "#C9A227", "#1A1A1A", "#F4EBD0"]}'::jsonb,57),
('DESIGN_STYLE','modern-luxury','Modern Luxury','Sang trọng hiện đại.',ARRAY['SIGNATURE']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"hex": ["#111111", "#C9A227", "#F4EBD0", "#5C4033"]}'::jsonb,58),
('DESIGN_STYLE','vietnamese-heritage','Vietnamese Heritage','Di sản Việt chọn lọc.',ARRAY['SIGNATURE','SEASONAL']::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#8C1C13", "#E4B363", "#2E4057", "#F6E8D6"]}'::jsonb,59),
('DESIGN_STYLE','premium-botanical','Premium Botanical','Botanical cao cấp.',ARRAY['SIGNATURE']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"hex": ["#1B4332", "#C9A227", "#F1FAEE", "#2D6A4F"]}'::jsonb,60),
('DESIGN_STYLE','contemporary-art','Contemporary Art','Nghệ thuật đương đại.',ARRAY['SIGNATURE']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"hex": ["#264653", "#E76F51", "#F4A261", "#E9C46A"]}'::jsonb,61),
('CHARACTER','gau-bac-cuc','Gấu Bắc Cực','',ARRAY['SEASONAL','KIDS']::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{"group": "ANIMAL"}'::jsonb,20),
('CHARACTER','chim-canh-cut','Chim cánh cụt','',ARRAY['SEASONAL','KIDS']::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{"group": "ANIMAL"}'::jsonb,21),
('CHARACTER','chu-lun','Chú lùn','',ARRAY['SEASONAL']::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{"group": "FESTIVE"}'::jsonb,22),
('CHARACTER','nguoi-banh-gung','Người bánh gừng','',ARRAY['SEASONAL']::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{"group": "FESTIVE"}'::jsonb,23),
('CHARACTER','linh-vat-dung-nam','Linh vật đúng năm','',ARRAY['SEASONAL']::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"group": "MASCOT"}'::jsonb,24),
('CHARACTER','linh-vat-de-thuong','Linh vật dễ thương','',ARRAY['SEASONAL','KIDS']::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"group": "MASCOT"}'::jsonb,25),
('CHARACTER','linh-vat-than-tai','Linh vật thần tài','',ARRAY['SEASONAL']::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"group": "MASCOT"}'::jsonb,26),
('CHARACTER','gia-dinh-linh-vat','Gia đình linh vật','',ARRAY['SEASONAL','FAMILY']::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"group": "FAMILY"}'::jsonb,27),
('CHARACTER','em-be-don-tet','Em bé đón Tết','',ARRAY['SEASONAL']::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"group": "KIDS"}'::jsonb,28),
('CHARACTER','gia-dinh-nhan-vat','Gia đình nhân vật','',ARRAY['FAMILY']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"group": "FAMILY"}'::jsonb,29),
('CHARACTER','em-be','Em bé','',ARRAY['KIDS','FAMILY']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"group": "KIDS"}'::jsonb,30),
('CHARACTER','ky-lan','Kỳ lân','',ARRAY['KIDS']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"group": "FANTASY"}'::jsonb,31),
('CHARACTER','rong-con','Rồng con','',ARRAY['KIDS','SEASONAL']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"group": "FANTASY"}'::jsonb,32),
('DECORATIVE_MOTIF','vong-nguyet-que','Vòng nguyệt quế','','{}'::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{"group": "FESTIVE"}'::jsonb,30),
('DECORATIVE_MOTIF','qua-chau','Quả châu','','{}'::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{"group": "FESTIVE"}'::jsonb,31),
('DECORATIVE_MOTIF','caro-tartan','Caro Tartan','','{}'::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{"group": "BACKGROUND"}'::jsonb,32),
('DECORATIVE_MOTIF','ngoi-sao','Ngôi sao','','{}'::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{"group": "ORNAMENT"}'::jsonb,33),
('DECORATIVE_MOTIF','canh-thong','Cành thông','','{}'::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{"group": "NATURE"}'::jsonb,34),
('DECORATIVE_MOTIF','banh-chung','Bánh chưng','','{}'::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"group": "TRADITION"}'::jsonb,35),
('DECORATIVE_MOTIF','li-xi','Lì xì','','{}'::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"group": "TRADITION"}'::jsonb,36),
('DECORATIVE_MOTIF','thoi-vang','Thỏi vàng','','{}'::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"group": "TRADITION"}'::jsonb,37),
('DECORATIVE_MOTIF','dong-tien','Đồng tiền','','{}'::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"group": "TRADITION"}'::jsonb,38),
('DECORATIVE_MOTIF','cay-quat','Cây quất','','{}'::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"group": "FLORAL"}'::jsonb,39),
('DECORATIVE_MOTIF','may-cach-dieu','Mây cách điệu','','{}'::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"group": "TRADITION"}'::jsonb,40),
('DECORATIVE_MOTIF','hoa-van-a-dong','Hoa văn Á Đông','','{}'::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"group": "ORNAMENT"}'::jsonb,41),
('DECORATIVE_MOTIF','hoa-cuc','Hoa cúc','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"group": "FLORAL"}'::jsonb,42),
('DECORATIVE_MOTIF','la-monstera','Lá monstera','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"group": "FLORAL"}'::jsonb,43),
('DECORATIVE_MOTIF','soc-ke','Sọc kẻ','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"group": "GEOMETRIC"}'::jsonb,44),
('DECORATIVE_MOTIF','cham-bi','Chấm bi','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"group": "BACKGROUND"}'::jsonb,45),
('DECORATIVE_MOTIF','vien-trang-tri','Viền trang trí','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"group": "ORNAMENT"}'::jsonb,46),
('DECORATIVE_MOTIF','chu-thu-phap','Chữ thư pháp','','{}'::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"group": "LETTERING"}'::jsonb,47),
('DECORATIVE_MOTIF','chu-viet-tay','Chữ viết tay','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"group": "LETTERING"}'::jsonb,48)
ON CONFLICT ("category", "key") DO NOTHING;

UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'FAMILY') WHERE "category" = 'TARGET_CUSTOMER' AND "key" = 'gia-dinh-tre' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'FAMILY') WHERE "category" = 'TARGET_CUSTOMER' AND "key" = 'gia-dinh-nhieu-the-he' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'FAMILY') WHERE "category" = 'TARGET_CUSTOMER' AND "key" = 'phu-huynh-co-con-nho' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'LIFESTYLE') WHERE "category" = 'TARGET_CUSTOMER' AND "key" = 'nguoi-yeu-thich-trang-tri-nha' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'LIFESTYLE') WHERE "category" = 'TARGET_CUSTOMER' AND "key" = 'nguoi-tre-song-doc-lap' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'NEED') WHERE "category" = 'TARGET_CUSTOMER' AND "key" = 'nguoi-mua-qua-tang' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'SEGMENT') WHERE "category" = 'TARGET_CUSTOMER' AND "key" = 'khach-hang-cao-cap' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'LIFESTYLE') WHERE "category" = 'TARGET_CUSTOMER' AND "key" = 'khach-thich-thiet-ke-de-thuong' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'LIFESTYLE') WHERE "category" = 'TARGET_CUSTOMER' AND "key" = 'khach-thich-noi-that-toi-gian' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'LIFESTYLE') WHERE "category" = 'TARGET_CUSTOMER' AND "key" = 'khach-yeu-thich-van-hoa-viet-nam' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'NEED') WHERE "category" = 'TARGET_CUSTOMER' AND "key" = 'khach-trang-tri-nha-theo-mua-vu' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'NEED') WHERE "category" = 'TARGET_CUSTOMER' AND "key" = 'khach-thich-san-pham-ca-nhan-hoa' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'FESTIVE') WHERE "category" = 'CHARACTER' AND "key" = 'ong-gia-noel' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'ANIMAL') WHERE "category" = 'CHARACTER' AND "key" = 'tuan-loc' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'FESTIVE') WHERE "category" = 'CHARACTER' AND "key" = 'nguoi-tuyet' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'ANIMAL') WHERE "category" = 'CHARACTER' AND "key" = 'gau-giang-sinh' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'MASCOT') WHERE "category" = 'CHARACTER' AND "key" = 'linh-vat-con-giap' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'FESTIVE') WHERE "category" = 'CHARACTER' AND "key" = 'ong-do' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'FESTIVE') WHERE "category" = 'CHARACTER' AND "key" = 'chu-cuoi-chi-hang' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'ANIMAL') WHERE "category" = 'CHARACTER' AND "key" = 'tho-ngoc' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'FESTIVE') WHERE "category" = 'CHARACTER' AND "key" = 'bi-ngo-de-thuong' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'KIDS') WHERE "category" = 'CHARACTER' AND "key" = 'khung-long-con' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'KIDS') WHERE "category" = 'CHARACTER' AND "key" = 'cong-chua' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'KIDS') WHERE "category" = 'CHARACTER' AND "key" = 'phi-hanh-gia-nhi' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'ANIMAL') WHERE "category" = 'CHARACTER' AND "key" = 'thu-rung-de-thuong' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'ANIMAL') WHERE "category" = 'CHARACTER' AND "key" = 'cun-va-meo' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'NATURE') WHERE "category" = 'DECORATIVE_MOTIF' AND "key" = 'cay-thong' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'NATURE') WHERE "category" = 'DECORATIVE_MOTIF' AND "key" = 'bong-tuyet' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'FESTIVE') WHERE "category" = 'DECORATIVE_MOTIF' AND "key" = 'chuong-vang' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'FESTIVE') WHERE "category" = 'DECORATIVE_MOTIF' AND "key" = 'keo-gay' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'FESTIVE') WHERE "category" = 'DECORATIVE_MOTIF' AND "key" = 'hop-qua' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'BACKGROUND') WHERE "category" = 'DECORATIVE_MOTIF' AND "key" = 'hoa-tiet-caro' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'FLORAL') WHERE "category" = 'DECORATIVE_MOTIF' AND "key" = 'hoa-mai' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'FLORAL') WHERE "category" = 'DECORATIVE_MOTIF' AND "key" = 'hoa-dao' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'TRADITION') WHERE "category" = 'DECORATIVE_MOTIF' AND "key" = 'bao-li-xi' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'LETTERING') WHERE "category" = 'DECORATIVE_MOTIF' AND "key" = 'cau-doi' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'TRADITION') WHERE "category" = 'DECORATIVE_MOTIF' AND "key" = 'may-cat-tuong' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'TRADITION') WHERE "category" = 'DECORATIVE_MOTIF' AND "key" = 'den-long' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'NATURE') WHERE "category" = 'DECORATIVE_MOTIF' AND "key" = 'trang-ram' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'FESTIVE') WHERE "category" = 'DECORATIVE_MOTIF' AND "key" = 'mang-nhen' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'FLORAL') WHERE "category" = 'DECORATIVE_MOTIF' AND "key" = 'la-nhiet-doi' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'NATURE') WHERE "category" = 'DECORATIVE_MOTIF' AND "key" = 'la-phong' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'GEOMETRIC') WHERE "category" = 'DECORATIVE_MOTIF' AND "key" = 'hinh-hoc-toi-gian' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'ORNAMENT') WHERE "category" = 'DECORATIVE_MOTIF' AND "key" = 'trai-tim' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'FESTIVE') WHERE "category" = 'DECORATIVE_MOTIF' AND "key" = 'sao-va-hanh-tinh' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'ORNAMENT') WHERE "category" = 'DECORATIVE_MOTIF' AND "key" = 'lau-dai' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'ORNAMENT') WHERE "category" = 'DECORATIVE_MOTIF' AND "key" = 'mai-nha-va-cua-so' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('group', 'ORNAMENT') WHERE "category" = 'DECORATIVE_MOTIF' AND "key" = 'dung-cu-bep' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'group');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('defaultLanguage', 'EN') WHERE "category" = 'DESIGN_THEME' AND "key" = 'giang-sinh' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'defaultLanguage');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('defaultLanguage', 'VI') WHERE "category" = 'DESIGN_THEME' AND "key" = 'tet-viet-nam' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'defaultLanguage');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('defaultLanguage', 'EN') WHERE "category" = 'DESIGN_THEME' AND "key" = 'halloween' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'defaultLanguage');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('defaultLanguage', 'EN') WHERE "category" = 'DESIGN_THEME' AND "key" = 'valentine' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'defaultLanguage');
UPDATE "CreativeOption" SET "attributes" = "attributes" || jsonb_build_object('defaultLanguage', 'VI') WHERE "category" = 'DESIGN_THEME' AND "key" = 'trung-thu' AND "source" = 'SYSTEM' AND NOT ("attributes" ? 'defaultLanguage');
UPDATE "CreativeOption" SET "productLines" = array_append("productLines", 'FAMILY') WHERE "category" = 'DESIGN_STYLE' AND "key" = 'japandi' AND "source" = 'SYSTEM' AND NOT ('FAMILY' = ANY ("productLines"));
UPDATE "CreativeOption" SET "relatedThemes" = array_append("relatedThemes", 'tet-viet-nam') WHERE "category" = 'DESIGN_STYLE' AND "key" = 'festive-signature' AND "source" = 'SYSTEM' AND NOT ('tet-viet-nam' = ANY ("relatedThemes"));
