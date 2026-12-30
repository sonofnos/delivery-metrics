import { describe, expect, it } from "vitest";
import { fmtHours, fmtPct, median, parseSpan, percentile } from "../src/stats.js";

describe("median", () => {
  it("has no answer for nothing", () => expect(median([])).toBeUndefined());
  it("takes the middle of an odd count", () => expect(median([9, 1, 5])).toBe(5));
  it("averages the middle two of an even count", () => expect(median([4, 1, 3, 2])).toBe(2.5));
  it("does not reorder the caller's array", () => {
    const xs = [3, 1, 2];
    median(xs);
    expect(xs).toEqual([3, 1, 2]);
  });
});

describe("percentile", () => {
  const xs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  it("uses nearest rank", () => {
    expect(percentile(xs, 90)).toBe(9);
    expect(percentile(xs, 100)).toBe(10);
    expect(percentile(xs, 50)).toBe(5);
  });
  it("returns the only value for one sample", () => expect(percentile([7], 90)).toBe(7));
  it("has no answer for nothing", () => expect(percentile([], 90)).toBeUndefined());
  it("p0 still returns a real sample", () => expect(percentile(xs, 0)).toBe(1));
});

describe("formatting", () => {
  it("switches to days after two days", () => {
    expect(fmtHours(47)).toBe("47h");
    expect(fmtHours(48)).toBe("2d");
  });
  it("says no data instead of zero", () => {
    expect(fmtHours(undefined)).toBe("no data");
    expect(fmtPct(undefined)).toBe("no data");
  });
  it("keeps a real zero", () => {
    expect(fmtHours(0)).toBe("0h");
    expect(fmtPct(0)).toBe("0%");
  });
});

describe("parseSpan", () => {
  it("reads hours, days and weeks", () => {
    expect(parseSpan("24h")).toBe(86_400_000);
    expect(parseSpan("2d")).toBe(172_800_000);
    expect(parseSpan("1w")).toBe(604_800_000);
  });
  it("rejects nonsense and zero", () => {
    expect(() => parseSpan("ninety")).toThrow(/cannot read/);
    expect(() => parseSpan("0d")).toThrow(/zero/);
    expect(() => parseSpan("-3d")).toThrow(/cannot read/);
  });
});
