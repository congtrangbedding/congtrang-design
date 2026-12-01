import { createHash } from "node:crypto";
import sharp from "sharp";
import { MOCK_CAPABILITIES } from "./capabilities";
import type { ImageEditRequest, ImageGenerateRequest, ImageProvider, ImageResult } from "./types";

const PALETTE = ["#B3121B", "#1F4D3A", "#C8932B", "#7A1F2B", "#2F5D8A", "#D9A441"];

function escapeXml(s: string) {
  return s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);
}

/**
 * Offline deterministic images for development and automated tests. Every image is visibly labelled
 * "MOCK — không phải AI thật". It is never used as a fallback for a failed real provider.
 */
export class MockImageProvider implements ImageProvider {
  readonly id = "MOCK" as const;
  readonly model = MOCK_CAPABILITIES.model;
  readonly isPaid = false;
  readonly notConfiguredReason = null;
  readonly capabilities = MOCK_CAPABILITIES;

  constructor(private readonly behaviour: "ok" | "fail" | "timeout" | "empty" = "ok") {}

  private check() {
    if (this.behaviour === "fail") throw Object.assign(new Error("mock server error"), { status: 500 });
    if (this.behaviour === "timeout") throw Object.assign(new Error("Request timed out."), { name: "APIConnectionTimeoutError" });
  }

  async generate(req: ImageGenerateRequest): Promise<ImageResult> {
    this.check();
    const w = req.size.width ?? 1536;
    const h = req.size.height ?? 1024;
    if (this.behaviour === "empty") return { data: Buffer.from("not an image"), mimeType: "image/png", model: this.model, requestId: null, usage: null, sentParams: {} };
    const seed = createHash("sha256").update(`${req.prompt}#${req.slot}`).digest();
    const bg = PALETTE[seed[0]! % PALETTE.length]!;
    const accent = PALETTE[(seed[1]! + 1) % PALETTE.length]!;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
      <rect width="100%" height="100%" fill="${bg}"/>
      <circle cx="${Math.round(w * (0.3 + (seed[2]! % 40) / 100))}" cy="${Math.round(h * 0.5)}" r="${Math.round(h * 0.28)}" fill="${accent}" opacity="0.85"/>
      <rect x="${Math.round(w * 0.06)}" y="${Math.round(h * 0.08)}" width="${Math.round(w * 0.5)}" height="${Math.round(h * 0.1)}" fill="#ffffff" opacity="0.9"/>
      <text x="${Math.round(w * 0.08)}" y="${Math.round(h * 0.15)}" font-family="sans-serif" font-size="${Math.round(h * 0.05)}" fill="#111">${escapeXml(`MOCK — không phải AI thật · #${req.slot}`)}</text>
    </svg>`;
    const data = await sharp(Buffer.from(svg)).png().toBuffer();
    return {
      data,
      mimeType: "image/png",
      model: this.model,
      requestId: `mock-${seed.toString("hex").slice(0, 12)}`,
      usage: null,
      sentParams: { size: `${w}x${h}`, quality: req.quality, references: req.references.length },
    };
  }

  async edit(req: ImageEditRequest): Promise<ImageResult> {
    this.check();
    const meta = await sharp(req.base.data).metadata();
    const data = await sharp(req.base.data)
      .modulate({ saturation: 1.25, brightness: 1.05 })
      .composite([
        {
          input: Buffer.from(
            `<svg xmlns="http://www.w3.org/2000/svg" width="${meta.width}" height="${meta.height}"><rect x="0" y="${Math.round((meta.height ?? 100) * 0.9)}" width="100%" height="${Math.round((meta.height ?? 100) * 0.1)}" fill="#000" opacity="0.35"/></svg>`,
          ),
        },
      ])
      .png()
      .toBuffer();
    return { data, mimeType: "image/png", model: this.model, requestId: "mock-edit", usage: null, sentParams: { operation: "edit", references: req.references.length } };
  }
}
