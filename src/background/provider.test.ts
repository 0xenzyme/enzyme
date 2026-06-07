import { afterEach, describe, expect, it, vi } from "vitest";
import { translateWithOpenAICompatible } from "./provider";

describe("translateWithOpenAICompatible", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("calls chat completions and parses JSON translations", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          choices: [{ message: { content: "{\"translations\":[\"你好\",\"世界\"]}" } }]
        })
      }))
    );

    const result = await translateWithOpenAICompatible(
      { baseURL: "https://api.example.com/v1", model: "gpt-test", apiKey: "secret" },
      ["Hello", "World"]
    );

    expect(result).toEqual(["你好", "世界"]);
    expect(fetch).toHaveBeenCalledWith(
      "https://api.example.com/v1/chat/completions",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer secret",
          "Content-Type": "application/json"
        })
      })
    );
  });

  it("throws a readable error when provider request fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 401,
        text: async () => "invalid api key"
      }))
    );

    await expect(
      translateWithOpenAICompatible(
        { baseURL: "https://api.example.com/v1", model: "gpt-test", apiKey: "bad" },
        ["Hello"]
      )
    ).rejects.toThrow("Provider request failed: 401 invalid api key");
  });

  it("rejects provider JSON with the wrong translation count", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          choices: [{ message: { content: "{\"translations\":[\"你好\"]}" } }]
        })
      }))
    );

    await expect(
      translateWithOpenAICompatible(
        { baseURL: "https://api.example.com/v1", model: "gpt-test", apiKey: "secret" },
        ["Hello", "World"]
      )
    ).rejects.toThrow("Provider response translation count did not match request count");
  });
});
