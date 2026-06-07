import { type FormEvent, useEffect, useState } from "react";
import { requestProviderHostPermission } from "../shared/permissions";
import {
  clearTranslationCache,
  getTranslatorSettings,
  saveTranslatorSettings
} from "../shared/storage";
import type { TranslatorSettings } from "../shared/types";
import "./Options.css";

const EMPTY_SETTINGS: TranslatorSettings = {
  baseURL: "",
  model: "",
  apiKey: ""
};

type MessageTone = "neutral" | "success" | "error";

interface FormMessage {
  tone: MessageTone;
  text: string;
}

function normalizeSettings(settings: TranslatorSettings): TranslatorSettings {
  return {
    baseURL: settings.baseURL.trim(),
    model: settings.model.trim(),
    apiKey: settings.apiKey.trim()
  };
}

function isComplete(settings: TranslatorSettings): boolean {
  return Boolean(settings.baseURL && settings.model && settings.apiKey);
}

export function Options() {
  const [settings, setSettings] = useState<TranslatorSettings>(EMPTY_SETTINGS);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [message, setMessage] = useState<FormMessage>({
    tone: "neutral",
    text: "配置 OpenAI-compatible 服务后即可翻译当前网页。"
  });

  useEffect(() => {
    let cancelled = false;

    void getTranslatorSettings()
      .then((storedSettings) => {
        if (!cancelled) setSettings(storedSettings);
      })
      .catch(() => {
        if (!cancelled) setMessage({ tone: "error", text: "读取设置失败。" });
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  function updateField(field: keyof TranslatorSettings, value: string): void {
    setSettings((current) => ({ ...current, [field]: value }));
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const nextSettings = normalizeSettings(settings);

    if (!isComplete(nextSettings)) {
      setMessage({ tone: "error", text: "请填写 baseURL、model 和 apiKey。" });
      return;
    }

    setIsSaving(true);
    try {
      const granted = await requestProviderHostPermission(nextSettings.baseURL);
      if (!granted) {
        setMessage({ tone: "error", text: "未授予 provider 访问权限。" });
        return;
      }

      await saveTranslatorSettings(nextSettings);
      setSettings(nextSettings);
      setMessage({ tone: "success", text: "设置已保存。" });
    } catch (error) {
      setMessage({
        tone: "error",
        text: error instanceof TypeError ? "baseURL 无效。" : "保存设置失败。"
      });
    } finally {
      setIsSaving(false);
    }
  }

  async function clearCache(): Promise<void> {
    setIsClearing(true);
    try {
      await clearTranslationCache();
      setMessage({ tone: "success", text: "缓存已清除。" });
    } catch {
      setMessage({ tone: "error", text: "清除缓存失败。" });
    } finally {
      setIsClearing(false);
    }
  }

  return (
    <main className="options">
      <section className="options__panel" aria-labelledby="options-title">
        <header className="options__header">
          <h1 id="options-title">沉浸式翻译设置</h1>
          <p>API Key 只保存在本地浏览器扩展存储中。</p>
        </header>

        <form className="options__form" onSubmit={(event) => void save(event)}>
          <label>
            <span>baseURL</span>
            <input
              aria-label="baseURL"
              autoComplete="url"
              disabled={isLoading || isSaving}
              placeholder="https://api.openai.com/v1"
              value={settings.baseURL}
              onChange={(event) => updateField("baseURL", event.target.value)}
            />
          </label>

          <label>
            <span>model</span>
            <input
              aria-label="model"
              autoComplete="off"
              disabled={isLoading || isSaving}
              placeholder="gpt-4.1-mini"
              value={settings.model}
              onChange={(event) => updateField("model", event.target.value)}
            />
          </label>

          <label>
            <span>apiKey</span>
            <input
              aria-label="apiKey"
              autoComplete="off"
              disabled={isLoading || isSaving}
              placeholder="sk-..."
              type="password"
              value={settings.apiKey}
              onChange={(event) => updateField("apiKey", event.target.value)}
            />
          </label>

          <div className="options__actions">
            <button className="options__button options__button--primary" disabled={isSaving}>
              {isSaving ? "保存中..." : "保存设置"}
            </button>
            <button
              className="options__button"
              disabled={isClearing}
              type="button"
              onClick={() => void clearCache()}
            >
              {isClearing ? "清除中..." : "清除缓存"}
            </button>
          </div>
        </form>

        <p className={`options__message options__message--${message.tone}`} role="status">
          {message.text}
        </p>
      </section>
    </main>
  );
}
