import type { ProviderConnectionTestResult, TranslatorProfile } from "../shared/types";

interface ChatCompletionResponse {
  choices?: Array<{ message?: { content?: string } }>;
}

class ProviderRequestError extends Error {
  constructor(
    messagePrefix: string,
    readonly requestURL: string,
    readonly status: number,
    readonly responseBody: string
  ) {
    super(`${messagePrefix}: ${status} ${responseBody}`);
  }
}

function compactBody(body: string): string {
  return body.replace(/\s+/g, " ").trim().slice(0, 600);
}

async function readResponseText(response: Response): Promise<string> {
  return response.text();
}

async function responseErrorBody(response: Response): Promise<string> {
  return compactBody(await readResponseText(response));
}

export function completionURL(baseURL: string): string {
  const trimmed = baseURL.replace(/\/+$/, "");
  if (trimmed.endsWith("/chat/completions")) return trimmed;
  return `${trimmed}/chat/completions`;
}

function providerRequestURL(settings: TranslatorProfile): string {
  if (settings.providerType === "deepl" || settings.providerType === "deeplx") {
    return settings.baseURL;
  }
  return completionURL(settings.baseURL);
}

function parseTranslationContent(content: string, expectedCount: number): string[] {
  const parsed = JSON.parse(content) as { translations?: unknown };

  if (
    !Array.isArray(parsed.translations) ||
    parsed.translations.length !== expectedCount ||
    !parsed.translations.every((translation) => typeof translation === "string")
  ) {
    throw new Error("Provider response translation count did not match request count");
  }

  return parsed.translations;
}

function parseProviderJSON<T>(body: string, requestURL: string, messagePrefix: string): T {
  try {
    return JSON.parse(body) as T;
  } catch {
    throw new ProviderRequestError(
      messagePrefix,
      requestURL,
      200,
      `Provider returned non-JSON response: ${compactBody(body)}`
    );
  }
}

function messageContent(data: ChatCompletionResponse): string {
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("Provider response did not include message content");
  return content;
}

export async function translateWithOpenAICompatible(
  settings: TranslatorProfile,
  texts: string[]
): Promise<string[]> {
  if (texts.length === 0) return [];
  const requestURL = completionURL(settings.baseURL);

  const response = await fetch(requestURL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${settings.apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: settings.model,
      temperature: 0,
      messages: [
        {
          role: "system",
          content:
            "你是一位专业的翻译助手，请将以下内容翻译成中文，保持格式不变。保留数字、URL、产品名和格式线索。请只返回严格 JSON。"
        },
        {
          role: "user",
          content: JSON.stringify({
            format: { translations: ["按相同顺序返回译文"] },
            instruction: "将 texts 数组中的每一项翻译为简体中文。",
            texts
          })
        }
      ]
    })
  });

  if (!response.ok) {
    throw new ProviderRequestError(
      "Provider request failed",
      requestURL,
      response.status,
      await responseErrorBody(response)
    );
  }

  const body = await readResponseText(response);
  const data = parseProviderJSON<ChatCompletionResponse>(
    body,
    requestURL,
    "Provider request failed"
  );
  const content = messageContent(data);

  return parseTranslationContent(content, texts.length);
}

async function testOpenAICompatibleConnection(
  settings: TranslatorProfile
): Promise<ProviderConnectionTestResult> {
  const requestURL = completionURL(settings.baseURL);

  const response = await fetch(requestURL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${settings.apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: settings.model,
      temperature: 0,
      messages: [
        {
          role: "user",
          content: "Reply with exactly: OK"
        }
      ]
    })
  });

  if (!response.ok) {
    throw new ProviderRequestError(
      "Provider request failed",
      requestURL,
      response.status,
      await responseErrorBody(response)
    );
  }

  const body = await readResponseText(response);
  const data = parseProviderJSON<ChatCompletionResponse>(
    body,
    requestURL,
    "Provider request failed"
  );

  return {
    ok: true,
    requestURL,
    translatedText: messageContent(data)
  };
}

interface DeepLResponse {
  translations?: Array<{ text?: string }>;
}

function parseDeepLResponse(data: DeepLResponse, expectedCount: number): string[] {
  const translations = data.translations?.map((translation) => translation.text);
  if (
    !Array.isArray(translations) ||
    translations.length !== expectedCount ||
    !translations.every((translation) => typeof translation === "string")
  ) {
    throw new Error("DeepL response translation count did not match request count");
  }

  return translations;
}

export async function translateWithDeepL(
  settings: TranslatorProfile,
  texts: string[]
): Promise<string[]> {
  if (texts.length === 0) return [];
  const requestURL = settings.baseURL;

  const body = new URLSearchParams();
  for (const text of texts) body.append("text", text);
  body.set("target_lang", "ZH-HANS");

  const response = await fetch(requestURL, {
    method: "POST",
    headers: {
      Authorization: `DeepL-Auth-Key ${settings.apiKey}`,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body
  });

  if (!response.ok) {
    throw new ProviderRequestError(
      "DeepL request failed",
      requestURL,
      response.status,
      await responseErrorBody(response)
    );
  }

  const responseBody = await readResponseText(response);
  return parseDeepLResponse(
    parseProviderJSON<DeepLResponse>(responseBody, requestURL, "DeepL request failed"),
    texts.length
  );
}

interface DeepLXResponse {
  code?: number;
  data?: string;
  message?: string;
}

function parseDeepLXResponse(
  data: DeepLXResponse,
  requestURL: string,
  fallbackStatus: number
): string {
  if (typeof data.code === "number" && data.code >= 400) {
    throw new ProviderRequestError(
      "DeepLX request failed",
      requestURL,
      data.code,
      data.message ?? `DeepLX returned code ${data.code}`
    );
  }

  if (typeof data.data !== "string") {
    throw new ProviderRequestError(
      "DeepLX request failed",
      requestURL,
      fallbackStatus,
      data.message ?? "DeepLX response did not include data"
    );
  }

  return data.data;
}

function deepLXHeaders(apiKey: string): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json"
  };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  return headers;
}

async function translateDeepLXText(settings: TranslatorProfile, text: string): Promise<string> {
  const requestURL = settings.baseURL;
  const response = await fetch(requestURL, {
    method: "POST",
    headers: deepLXHeaders(settings.apiKey),
    body: JSON.stringify({
      text,
      source_lang: "auto",
      target_lang: "ZH"
    })
  });

  if (!response.ok) {
    throw new ProviderRequestError(
      "DeepLX request failed",
      requestURL,
      response.status,
      await responseErrorBody(response)
    );
  }

  const responseBody = await readResponseText(response);
  return parseDeepLXResponse(
    parseProviderJSON<DeepLXResponse>(responseBody, requestURL, "DeepLX request failed"),
    requestURL,
    response.status
  );
}

export async function translateWithDeepLX(
  settings: TranslatorProfile,
  texts: string[]
): Promise<string[]> {
  if (texts.length === 0) return [];
  return Promise.all(texts.map((text) => translateDeepLXText(settings, text)));
}

export async function translateWithProvider(
  settings: TranslatorProfile,
  texts: string[]
): Promise<string[]> {
  if (settings.providerType === "deepl") return translateWithDeepL(settings, texts);
  if (settings.providerType === "deeplx") return translateWithDeepLX(settings, texts);
  return translateWithOpenAICompatible(settings, texts);
}

export async function testProviderConnection(
  settings: TranslatorProfile
): Promise<ProviderConnectionTestResult> {
  const requestURL = providerRequestURL(settings);

  try {
    if (settings.providerType === "openai-compatible") {
      return await testOpenAICompatibleConnection(settings);
    }

    if (settings.providerType === "deeplx") {
      const [translatedText] = await translateWithDeepLX(settings, ["Connection test"]);
      return { ok: true, requestURL, translatedText };
    }

    const [translatedText] = await translateWithDeepL(settings, ["Connection test"]);
    return { ok: true, requestURL, translatedText };
  } catch (error) {
    if (error instanceof ProviderRequestError) {
      return {
        ok: false,
        requestURL: error.requestURL,
        status: error.status,
        error: error.message,
        responseBody: error.responseBody
      };
    }

    return {
      ok: false,
      requestURL,
      error: error instanceof Error ? error.message : "unknown-provider-error"
    };
  }
}
