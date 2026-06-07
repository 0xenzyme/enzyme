import { describe, expect, it, vi } from "vitest";
import { hostPatternFromBaseURL, requestProviderHostPermission } from "./permissions";

describe("hostPatternFromBaseURL", () => {
  it("converts https baseURL to origin wildcard", () => {
    expect(hostPatternFromBaseURL("https://api.openai.com/v1")).toBe("https://api.openai.com/*");
  });

  it("keeps explicit port", () => {
    expect(hostPatternFromBaseURL("http://localhost:8787/v1")).toBe("http://localhost:8787/*");
  });
});

describe("requestProviderHostPermission", () => {
  it("requests host access for the configured provider", async () => {
    const spy = vi.spyOn(chrome.permissions, "request");

    await expect(requestProviderHostPermission("https://api.openai.com/v1")).resolves.toBe(true);

    expect(spy).toHaveBeenCalledWith({ origins: ["https://api.openai.com/*"] });
  });
});
