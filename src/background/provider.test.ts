import { afterEach, describe, expect, it, vi } from "vitest";
import type { TranslatorProfile } from "../shared/types";
import {
  completionURL,
  testProviderConnection,
  translateWithDeepL,
  translateWithDeepLX,
  translateWithOpenAICompatible,
  translateWithProvider
} from "./provider";

function profile(overrides: Partial<TranslatorProfile> = {}): TranslatorProfile {
  return {
    id: "profile-test",
    name: "Test",
    providerType: "openai-compatible",
    presetId: "custom",
    baseURL: "https://api.example.com/v1",
    model: "gpt-test",
    apiKey: "secret",
    note: "",
    createdAt: 1,
    updatedAt: 1,
    ...overrides
  };
}

function jsonResponse(body: unknown): Pick<Response, "ok" | "text"> {
  return {
    ok: true,
    text: async () => JSON.stringify(body)
  };
}

describe("translateWithOpenAICompatible", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("calls chat completions and parses JSON translations", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          choices: [{ message: { content: "{\"translations\":[\"你好\",\"世界\"]}" } }]
        })
      )
    );

    const result = await translateWithOpenAICompatible(
      profile(),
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
    const requestBody = JSON.parse(vi.mocked(fetch).mock.calls[0]?.[1]?.body as string) as {
      messages: Array<{ role: string; content: string }>;
      model: string;
    };
    expect(requestBody.model).toBe("gpt-test");
    expect(requestBody.messages[0]).toMatchObject({
      role: "system",
      content: expect.stringContaining("你是一位专业的翻译助手")
    });
    expect(requestBody.messages[1]?.content).toContain("translations");
  });

  it("accepts a full chat completions URL without appending the path twice", () => {
    expect(completionURL("https://api.example.com/v1/chat/completions")).toBe(
      "https://api.example.com/v1/chat/completions"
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
        profile({ apiKey: "bad" }),
        ["Hello"]
      )
    ).rejects.toThrow("Provider request failed: 401 invalid api key");
  });

  it("rejects provider JSON with the wrong translation count", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          choices: [{ message: { content: "{\"translations\":[\"你好\"]}" } }]
        })
      )
    );

    await expect(
      translateWithOpenAICompatible(
        profile(),
        ["Hello", "World"]
      )
    ).rejects.toThrow("Provider response translation count did not match request count");
  });

  it("parses successful provider responses longer than the diagnostic preview limit", async () => {
    const longTranslation = `长译文-${"内容".repeat(400)}`;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          id: "resp-long",
          object: "chat.completion",
          model: "gpt-test",
          choices: [
            {
              message: {
                role: "assistant",
                content: JSON.stringify({ translations: [longTranslation] })
              }
            }
          ]
        })
      )
    );

    await expect(translateWithOpenAICompatible(profile(), ["Hello"])).resolves.toEqual([
      longTranslation
    ]);
  });
});

describe("testProviderConnection", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("returns the request URL and status when a provider test fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 404,
        text: async () => "<html>\n  <body>not found</body>\n</html>"
      }))
    );

    await expect(testProviderConnection(profile())).resolves.toEqual({
      ok: false,
      requestURL: "https://api.example.com/v1/chat/completions",
      status: 404,
      error: "Provider request failed: 404 <html> <body>not found</body> </html>",
      responseBody: "<html> <body>not found</body> </html>"
    });
  });

  it("returns success when the provider translates the test text", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          choices: [{ message: { content: "OK" } }]
        })
      )
    );

    await expect(testProviderConnection(profile())).resolves.toEqual({
      ok: true,
      requestURL: "https://api.example.com/v1/chat/completions",
      translatedText: "OK"
    });
  });

  it("returns the response body when a successful provider request returns HTML", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        text: async () => "<!doctype html><title>Gateway</title>"
      }))
    );

    await expect(testProviderConnection(profile())).resolves.toEqual({
      ok: false,
      requestURL: "https://api.example.com/v1/chat/completions",
      status: 200,
      error:
        "Provider request failed: 200 Provider returned non-JSON response: <!doctype html><title>Gateway</title>",
      responseBody: "Provider returned non-JSON response: <!doctype html><title>Gateway</title>"
    });
  });

  it("tests DeepLX connections through the translate endpoint", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          code: 200,
          data: "连接测试"
        })
      )
    );

    await expect(
      testProviderConnection(
        profile({
          providerType: "deeplx",
          presetId: "deeplx",
          baseURL: "http://127.0.0.1:1188/translate",
          model: "",
          apiKey: ""
        })
      )
    ).resolves.toEqual({
      ok: true,
      requestURL: "http://127.0.0.1:1188/translate",
      translatedText: "连接测试"
    });
  });
});

describe("translateWithDeepL", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("calls DeepL translate endpoint and parses translations", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          translations: [{ text: "你好" }, { text: "世界" }]
        })
      )
    );

    const result = await translateWithDeepL(
      profile({
        providerType: "deepl",
        presetId: "deepl-free",
        baseURL: "https://api-free.deepl.com/v2/translate",
        model: "",
        apiKey: "deepl-key"
      }),
      ["Hello", "World"]
    );

    expect(result).toEqual(["你好", "世界"]);
    expect(fetch).toHaveBeenCalledWith(
      "https://api-free.deepl.com/v2/translate",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "DeepL-Auth-Key deepl-key",
          "Content-Type": "application/x-www-form-urlencoded"
        }),
        body: expect.any(URLSearchParams)
      })
    );

    const requestBody = vi.mocked(fetch).mock.calls[0]?.[1]?.body as URLSearchParams;
    expect(requestBody.getAll("text")).toEqual(["Hello", "World"]);
    expect(requestBody.get("target_lang")).toBe("ZH-HANS");
  });

  it("throws a readable error when DeepL request fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 403,
        text: async () => "authorization failed"
      }))
    );

    await expect(
      translateWithDeepL(
        profile({
          providerType: "deepl",
          presetId: "deepl-pro",
          baseURL: "https://api.deepl.com/v2/translate",
          model: "",
          apiKey: "bad"
        }),
        ["Hello"]
      )
    ).rejects.toThrow("DeepL request failed: 403 authorization failed");
  });
});

describe("translateWithDeepLX", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("calls the DeepLX translate endpoint and parses data responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          code: 200,
          data: "你好",
          source_lang: "EN",
          target_lang: "ZH"
        })
      )
    );

    const result = await translateWithDeepLX(
      profile({
        providerType: "deeplx",
        presetId: "deeplx",
        baseURL: "http://127.0.0.1:1188/translate",
        model: "",
        apiKey: ""
      }),
      ["Hello"]
    );

    expect(result).toEqual(["你好"]);
    expect(fetch).toHaveBeenCalledWith(
      "http://127.0.0.1:1188/translate",
      expect.objectContaining({
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          text: "Hello",
          source_lang: "auto",
          target_lang: "ZH"
        })
      })
    );
  });

  it("sends an optional bearer token when DeepLX apiKey is configured", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          code: 200,
          data: "你好"
        })
      )
    );

    await translateWithDeepLX(
      profile({
        providerType: "deeplx",
        presetId: "deeplx",
        baseURL: "https://deeplx.example.com/translate",
        model: "",
        apiKey: "deeplx-token"
      }),
      ["Hello"]
    );

    expect(fetch).toHaveBeenCalledWith(
      "https://deeplx.example.com/translate",
      expect.objectContaining({
        headers: {
          Authorization: "Bearer deeplx-token",
          "Content-Type": "application/json"
        }
      })
    );
  });

  it("throws a readable error when DeepLX returns an error code", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          code: 401,
          message: "Invalid access token"
        })
      )
    );

    await expect(
      translateWithDeepLX(
        profile({
          providerType: "deeplx",
          presetId: "deeplx",
          baseURL: "https://deeplx.example.com/translate",
          model: "",
          apiKey: "bad"
        }),
        ["Hello"]
      )
    ).rejects.toThrow("DeepLX request failed: 401 Invalid access token");
  });
});

describe("translateWithProvider", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("dispatches by provider type", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          translations: [{ text: "你好" }]
        })
      )
    );

    await expect(
      translateWithProvider(
        profile({
          providerType: "deepl",
          presetId: "deepl-free",
          baseURL: "https://api-free.deepl.com/v2/translate",
          model: "",
          apiKey: "deepl-key"
        }),
        ["Hello"]
      )
    ).resolves.toEqual(["你好"]);
  });

  it("dispatches DeepLX provider profiles", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          code: 200,
          data: "你好"
        })
      )
    );

    await expect(
      translateWithProvider(
        profile({
          providerType: "deeplx",
          presetId: "deeplx",
          baseURL: "http://127.0.0.1:1188/translate",
          model: "",
          apiKey: ""
        }),
        ["Hello"]
      )
    ).resolves.toEqual(["你好"]);
  });
});
