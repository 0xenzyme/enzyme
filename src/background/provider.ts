import type { TranslatorProfile } from "../shared/types";

interface ChatCompletionResponse {
  choices?: Array<{ message?: { content?: string } }>;
}

function completionURL(baseURL: string): string {
  return `${baseURL.replace(/\/+$/, "")}/chat/completions`;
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

export async function translateWithOpenAICompatible(
  settings: TranslatorProfile,
  texts: string[]
): Promise<string[]> {
  if (texts.length === 0) return [];

  const response = await fetch(completionURL(settings.baseURL), {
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
            "You are a professional translation engine. Translate each input into Simplified Chinese. Preserve meaning, numbers, URLs, product names, and formatting cues. Return strict JSON only."
        },
        {
          role: "user",
          content: JSON.stringify({
            format: { translations: ["translated text in same order"] },
            texts
          })
        }
      ]
    })
  });

  if (!response.ok) {
    throw new Error(`Provider request failed: ${response.status} ${await response.text()}`);
  }

  const data = (await response.json()) as ChatCompletionResponse;
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("Provider response did not include message content");

  return parseTranslationContent(content, texts.length);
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

  const body = new URLSearchParams();
  for (const text of texts) body.append("text", text);
  body.set("target_lang", "ZH-HANS");

  const response = await fetch(settings.baseURL, {
    method: "POST",
    headers: {
      Authorization: `DeepL-Auth-Key ${settings.apiKey}`,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body
  });

  if (!response.ok) {
    throw new Error(`DeepL request failed: ${response.status} ${await response.text()}`);
  }

  return parseDeepLResponse((await response.json()) as DeepLResponse, texts.length);
}

export async function translateWithProvider(
  settings: TranslatorProfile,
  texts: string[]
): Promise<string[]> {
  if (settings.providerType === "deepl") return translateWithDeepL(settings, texts);
  return translateWithOpenAICompatible(settings, texts);
}
