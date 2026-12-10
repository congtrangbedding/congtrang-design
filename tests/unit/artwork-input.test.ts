import { describe, expect, it } from "vitest";
import { RATIO_TOLERANCE, checkCompatibility, compatibilitySummary, ratioInfo } from "@/modules/commercial/artwork-input";

describe("PT-01.1 — artwork ratio detection (real pixel size)", () => {
  it("exact ratio, decimal, nearest standard, orientation and group", () => {
    expect(ratioInfo(1800, 1200)).toMatchObject({ exact: "3:2", decimal: 1.5, nearestStandard: "3:2", orientation: "LANDSCAPE", group: "Ngang 3:2" });
    expect(ratioInfo(1000, 1000)).toMatchObject({ orientation: "SQUARE", group: "Vuông 1:1" });
    expect(ratioInfo(1200, 1600)).toMatchObject({ nearestStandard: "3:4", orientation: "PORTRAIT", group: "Dọc 3:4" });
    expect(ratioInfo(1872, 1000)).toMatchObject({ nearestStandard: null, group: "Ngang · tỷ lệ riêng" });
    expect(ratioInfo(1800, 1000).group).toBe("Ngang ≈ 16:9"); // within the tolerance, not exact
    expect(() => ratioInfo(0, 10)).toThrow();
  });
});

describe("PT-01.1 — STRICT compatibility (warning only; never crop / stretch / pad automatically)", () => {
  const t = [
    { id: "a", label: "F06", productAspect: 1.8716 },
    { id: "b", label: "Vuông", productAspect: 1 },
  ];
  it("compatible only within the tolerance; summary counts", () => {
    const c = checkCompatibility({ width: 1872, height: 1000 }, t);
    expect(c.map((x) => x.compatible)).toEqual([true, false]);
    expect(c[1]!.note).toMatch(/Không tự cắt hay kéo giãn; mở rộng nền chỉ khi phần Tự khớp cho phép/);
    expect(compatibilitySummary(c)).toMatchObject({ compatible: 1, total: 2, tone: "warning" });
    const edge = 1.8716 * (1 + RATIO_TOLERANCE * 0.99);
    expect(checkCompatibility({ width: edge * 1000, height: 1000 }, t)[0]!.compatible).toBe(true);
    expect(checkCompatibility({ width: 1800, height: 1000 }, t)[0]!.compatible).toBe(false); // 3.8 % off
    expect(compatibilitySummary([])).toMatchObject({ total: 0, tone: "outline" });
    expect(compatibilitySummary(checkCompatibility({ width: 500, height: 500 }, [t[1]!]))).toMatchObject({ label: "Tương thích 1/1 Template", tone: "success" });
  });
});
