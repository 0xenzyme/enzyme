import { describe, expect, it } from "vitest";
import { profileFromPreset, providerPresetById } from "./providerPresets";

describe("provider presets", () => {
  it("prefills Kimi with the current API endpoint", () => {
    expect(providerPresetById("kimi-global")).toMatchObject({
      baseURL: "https://api.kimi.com/v1",
      model: "kimi-k2.6"
    });

    expect(profileFromPreset("kimi-global", 1)).toMatchObject({
      name: "Kimi",
      baseURL: "https://api.kimi.com/v1",
      model: "kimi-k2.6"
    });
  });
});
