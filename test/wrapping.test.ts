import { describe, expect, it } from "@effect/vitest";
import { giftWrapping, paperPatterns, ribbonKinds } from "../src/ui/components/wrapping.ts";

// Deterministic ids shaped like the app's UUIDs, so the spread is the same on every run.
const ids = Array.from({ length: 400 }, (_, index) => {
  const hex = (index * 2654435761 >>> 0).toString(16).padStart(8, "0");
  return `${hex}-${hex.slice(0, 4)}-4${hex.slice(1, 4)}-8${hex.slice(5, 8)}-${hex}${hex.slice(0, 4)}`;
});

describe("giftWrapping", () => {
  it("gives a gift the same wrapping every time", () => {
    const id = "1604ea27-1f25-4653-8dbe-c9cba0e03b05";
    expect(giftWrapping(id)).toEqual(giftWrapping(id));
  });

  it("spreads gifts over every pattern, ribbon kind and palette", () => {
    const wrappings = ids.map(giftWrapping);
    expect(new Set(wrappings.map((w) => w.pattern))).toEqual(new Set(paperPatterns));
    expect(new Set(wrappings.map((w) => w.ribbonKind))).toEqual(new Set(ribbonKinds));
    expect(new Set(wrappings.map((w) => w.paperStyle["--paper"])).size).toBe(8);
    // Most neighbours differ: far more distinct wrappings than palettes.
    expect(new Set(wrappings.map((w) => JSON.stringify(w))).size).toBeGreaterThan(300);
  });

  it("only emits curated values, never anything from the id", () => {
    const id = "x;background:url(https://evil.example)";
    const { paperStyle, ribbonStyle, paperClass, ribbonClass } = giftWrapping(id);
    for (const value of [...Object.values(paperStyle), ...Object.values(ribbonStyle), paperClass, ribbonClass]) {
      expect(value).not.toContain("evil");
      expect(value).not.toContain(";");
    }
  });
});
