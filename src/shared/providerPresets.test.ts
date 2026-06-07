import { describe, expect, it } from "vitest";
import { profileFromPreset, providerPresetById } from "./providerPresets";

describe("provider presets", () => {
  it("prefills Kimi with the current API endpoint", () => {
    expect(providerPresetById("kimi-global")).toMatchObject({
      baseURL: "https://api.moonshot.ai/v1",
      model: "kimi-k2.6"
    });

    expect(profileFromPreset("kimi-global", 1)).toMatchObject({
      name: "Kimi",
      baseURL: "https://api.moonshot.ai/v1",
      model: "kimi-k2.6"
    });
  });

  it("prefills Kimi Code with the coding API endpoint", () => {
    expect(providerPresetById("kimi-code")).toMatchObject({
      baseURL: "https://api.kimi.com/coding/v1",
      model: "kimi-for-coding"
    });
  });

  it("prefills DeepLX with a local translate endpoint and no model", () => {
    expect(providerPresetById("deeplx")).toMatchObject({
      name: "DeepLX",
      providerType: "deeplx",
      baseURL: "http://127.0.0.1:1188/translate",
      model: ""
    });
  });
});
