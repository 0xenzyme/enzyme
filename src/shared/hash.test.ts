import { describe, expect, it } from "vitest";
import { hashText, normalizeForHash } from "./hash";

describe("hashText", () => {
  it("normalizes whitespace before hashing", () => {
    expect(hashText("Hello   world")).toBe(hashText("Hello world"));
  });

  it("returns different hashes for different text", () => {
    expect(hashText("Hello world")).not.toBe(hashText("Hello translator"));
  });
});

describe("normalizeForHash", () => {
  it("trims and collapses whitespace", () => {
    expect(normalizeForHash("  A\n\nB\tC  ")).toBe("A B C");
  });
});
