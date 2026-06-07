import type { TranslatorSettings } from "../shared/types";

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
  settings: TranslatorSettings,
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
