import { afterEach, describe, expect, it, vi } from "vitest";
import { environmentLabel, supabaseTarget } from "@/lib/supabase/env";

describe("Supabase environment indicator", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("classifies local stacks as LOCAL", () => {
    for (const u of ["http://127.0.0.1:54321", "http://localhost:54321", "http://[::1]:54321", "http://host.docker.internal:54321"]) {
      expect(supabaseTarget(u)).toBe("LOCAL");
    }
  });

  it("classifies hosted projects as CLOUD", () => {
    expect(supabaseTarget("https://abcdefghijklmnop.supabase.co")).toBe("CLOUD");
  });

  it("labels without exposing URL or keys", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abcdefghijklmnop.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_example");
    const label = environmentLabel();
    expect(label).toEqual({ target: "CLOUD", label: "SUPABASE CLOUD" });
    expect(JSON.stringify(label)).not.toContain("abcdefghijklmnop");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
    expect(environmentLabel()?.label).toBe("LOCAL DEVELOPMENT");
  });

  it("returns null when Supabase is not configured", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    expect(environmentLabel()).toBeNull();
  });
});
