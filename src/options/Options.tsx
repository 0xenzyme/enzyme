import { type FormEvent, useEffect, useMemo, useState } from "react";
import { requestProviderHostPermission } from "../shared/permissions";
import {
  activeTranslatorProfile,
  clearTranslationCache,
  deleteTranslatorProfile,
  getTranslatorSettings,
  setActiveTranslatorProfile,
  upsertTranslatorProfile
} from "../shared/storage";
import { PROVIDER_PRESETS, profileFromPreset, providerPresetById } from "../shared/providerPresets";
import type {
  BackgroundRequest,
  ProviderConnectionTestResult,
  ProviderPresetId,
  TranslatorProfile,
  TranslatorSettings
} from "../shared/types";
import { APP_VERSION } from "../shared/version";
import "./Options.css";

type MessageTone = "neutral" | "success" | "error";
type EditableProfileField = "name" | "note" | "baseURL" | "model" | "apiKey";

interface FormMessage {
  tone: MessageTone;
  text: string;
}

interface TestProviderResponse {
  ok?: boolean;
  result?: ProviderConnectionTestResult;
  error?: string;
}

const EMPTY_SETTINGS: TranslatorSettings = {
  profiles: [],
  activeProfileId: null
};

function createProfile(presetId: ProviderPresetId): TranslatorProfile {
  return profileFromPreset(presetId);
}

function normalizeProfile(profile: TranslatorProfile): TranslatorProfile {
  return {
    ...profile,
    name: profile.name.trim(),
    baseURL: profile.baseURL.trim(),
    model: requiresModel(profile) ? profile.model.trim() : "",
    apiKey: profile.apiKey.trim(),
    note: profile.note.trim()
  };
}

function requiresModel(profile: TranslatorProfile): boolean {
  return profile.providerType === "openai-compatible";
}

function requiresApiKey(profile: TranslatorProfile): boolean {
  return profile.providerType !== "deeplx";
}

function isComplete(profile: TranslatorProfile): boolean {
  if (!profile.name || !profile.baseURL) return false;
  if (requiresApiKey(profile) && !profile.apiKey) return false;
  if (requiresModel(profile) && !profile.model) return false;
  return true;
}

function profileSubtitle(profile: TranslatorProfile): string {
  if (profile.providerType === "deepl") return "DeepL API";
  if (profile.providerType === "deeplx") return "DeepLX";
  return profile.model || "未填写 model";
}

function incompleteProfileMessage(profile: TranslatorProfile): string {
  if (profile.providerType === "deeplx") return "请填写配置名称和 baseURL。";
  if (profile.providerType === "deepl") return "请填写配置名称、baseURL 和 API Key。";
  return "请填写配置名称、baseURL、model 和 API Key。";
}

function baseURLPlaceholder(profile: TranslatorProfile): string {
  if (profile.providerType === "deepl") return "https://api.deepl.com/v2/translate";
  if (profile.providerType === "deeplx") return "http://127.0.0.1:1188/translate";
  return "https://api.openai.com/v1";
}

function apiKeyPlaceholder(profile: TranslatorProfile): string {
  if (profile.providerType === "deepl") return "DeepL Auth Key";
  if (profile.providerType === "deeplx") return "可选：DeepLX access token";
  return "sk-...";
}

function connectionMessage(result: ProviderConnectionTestResult): FormMessage {
  if (result.ok) {
    return {
      tone: "success",
      text: `连接成功：${result.requestURL}`
    };
  }

  const status = result.status ? `HTTP ${result.status}` : "请求失败";
  const detail = result.responseBody ?? result.error ?? "未知错误";
  return {
    tone: "error",
    text: `测试失败：${result.requestURL}，${status}，${detail}`
  };
}

export function Options() {
  const [settings, setSettings] = useState<TranslatorSettings>(EMPTY_SETTINGS);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [draft, setDraft] = useState<TranslatorProfile>(() => createProfile("kimi-global"));
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [message, setMessage] = useState<FormMessage>({
    tone: "neutral",
    text: "选择供应商预设，补充 API Key 后即可保存为配置。"
  });

  const activeProfile = useMemo(() => activeTranslatorProfile(settings), [settings]);
  const isExistingDraft = settings.profiles.some((profile) => profile.id === draft.id);
  const draftRequiresModel = requiresModel(draft);

  useEffect(() => {
    let cancelled = false;

    void getTranslatorSettings()
      .then((storedSettings) => {
        if (cancelled) return;
        setSettings(storedSettings);
        const initial = activeTranslatorProfile(storedSettings) ?? storedSettings.profiles[0];
        if (initial) {
          setSelectedProfileId(initial.id);
          setDraft(initial);
        }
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

  function updateDraft(field: EditableProfileField, value: string): void {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  function applyPreset(presetId: ProviderPresetId): void {
    const presetProfile = createProfile(presetId);
    setDraft((current) => {
      const previousPreset = providerPresetById(current.presetId);
      const shouldReplaceName = !current.name || current.name === previousPreset.name;
      const shouldReplaceNote = !current.note || current.note === previousPreset.note;

      return {
        ...current,
        name: shouldReplaceName ? presetProfile.name : current.name,
        providerType: presetProfile.providerType,
        presetId,
        baseURL: presetProfile.baseURL,
        model: presetProfile.model,
        note: shouldReplaceNote ? presetProfile.note : current.note
      };
    });
    setMessage({ tone: "neutral", text: `已套用 ${presetProfile.name} 预设。` });
  }

  function newProfile(presetId: ProviderPresetId = "kimi-global"): void {
    const nextProfile = createProfile(presetId);
    setSelectedProfileId(null);
    setDraft(nextProfile);
    setMessage({ tone: "neutral", text: "正在创建新配置。" });
  }

  function selectProfile(profile: TranslatorProfile): void {
    setSelectedProfileId(profile.id);
    setDraft(profile);
    setMessage({ tone: "neutral", text: "已载入配置。" });
  }

  async function saveDraft(makeActive: boolean): Promise<void> {
    const nextProfile = normalizeProfile(draft);

    if (!isComplete(nextProfile)) {
      setMessage({
        tone: "error",
        text: incompleteProfileMessage(nextProfile)
      });
      return;
    }

    setIsSaving(true);
    try {
      const granted = await requestProviderHostPermission(nextProfile.baseURL);
      if (!granted) {
        setMessage({ tone: "error", text: "未授予 provider 访问权限。" });
        return;
      }

      let nextSettings = await upsertTranslatorProfile(nextProfile);
      if (makeActive) nextSettings = await setActiveTranslatorProfile(nextProfile.id);
      setSettings(nextSettings);
      setSelectedProfileId(nextProfile.id);
      setDraft(nextProfile);
      setMessage({
        tone: "success",
        text: makeActive ? "配置已保存并设为当前。" : "配置已保存。"
      });
    } catch (error) {
      setMessage({
        tone: "error",
        text: error instanceof TypeError ? "baseURL 无效。" : "保存配置失败。"
      });
    } finally {
      setIsSaving(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    await saveDraft(false);
  }

  async function testConnection(): Promise<void> {
    const nextProfile = normalizeProfile(draft);

    if (!isComplete(nextProfile)) {
      setMessage({
        tone: "error",
        text: incompleteProfileMessage(nextProfile)
      });
      return;
    }

    setIsTesting(true);
    try {
      const granted = await requestProviderHostPermission(nextProfile.baseURL);
      if (!granted) {
        setMessage({ tone: "error", text: "未授予 provider 访问权限。" });
        return;
      }

      const request = {
        type: "ENZYME_TEST_PROVIDER",
        payload: { profile: nextProfile }
      } satisfies BackgroundRequest;
      const response = (await chrome.runtime.sendMessage(request)) as TestProviderResponse | undefined;
      if (response?.ok === false) throw new Error(response.error ?? "测试连接失败。");
      if (!response?.result) throw new Error("测试连接没有返回结果。");

      setMessage(connectionMessage(response.result));
    } catch (error) {
      setMessage({
        tone: "error",
        text: error instanceof Error ? error.message : "测试连接失败。"
      });
    } finally {
      setIsTesting(false);
    }
  }

  async function activateProfile(profileId = draft.id): Promise<void> {
    const nextSettings = await setActiveTranslatorProfile(profileId);
    setSettings(nextSettings);
    setMessage({ tone: "success", text: "当前配置已切换。" });
  }

  async function removeProfile(): Promise<void> {
    if (!isExistingDraft) return;
    const nextSettings = await deleteTranslatorProfile(draft.id);
    setSettings(nextSettings);
    const nextSelected = activeTranslatorProfile(nextSettings) ?? nextSettings.profiles[0];
    setSelectedProfileId(nextSelected?.id ?? null);
    setDraft(nextSelected ?? createProfile("kimi-global"));
    setMessage({ tone: "success", text: "配置已删除。" });
  }

  function duplicateProfile(): void {
    const now = Date.now();
    setSelectedProfileId(null);
    setDraft({
      ...draft,
      id: `profile-${now}-${Math.random().toString(36).slice(2, 8)}`,
      name: `${draft.name || "配置"} Copy`,
      createdAt: now,
      updatedAt: now
    });
    setMessage({ tone: "neutral", text: "已复制为新配置，保存后生效。" });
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
          <div>
            <h1 id="options-title">沉浸式翻译设置</h1>
            <p>管理多个翻译 provider profile，popup 里也可以快速切换当前配置。</p>
          </div>
          <button className="options__button options__button--primary" type="button" onClick={() => newProfile()}>
            新建配置
          </button>
        </header>

        <div className="options__manager">
          <aside className="options__profiles" aria-label="配置列表">
            {settings.profiles.length === 0 ? (
              <p className="options__empty">还没有保存的配置。</p>
            ) : (
              settings.profiles.map((profile) => (
                <button
                  className={`options__profile ${profile.id === selectedProfileId ? "options__profile--selected" : ""}`}
                  key={profile.id}
                  type="button"
                  onClick={() => selectProfile(profile)}
                >
                  <span>
                    <strong>{profile.name}</strong>
                    <small>{profileSubtitle(profile)}</small>
                  </span>
                  {profile.id === settings.activeProfileId ? <em>当前</em> : null}
                </button>
              ))
            )}
          </aside>

          <form className="options__editor" onSubmit={(event) => void save(event)}>
            <div className="options__editorHeader">
              <div>
                <h2>{isExistingDraft ? "编辑配置" : "新建配置"}</h2>
                <p>
                  当前使用：
                  <strong>{activeProfile?.name ?? "未设置"}</strong>
                </p>
              </div>
              <div className="options__editorActions">
                <button
                  className="options__button"
                  disabled={!isExistingDraft || draft.id === settings.activeProfileId}
                  type="button"
                  onClick={() => void activateProfile()}
                >
                  设为当前
                </button>
                <button className="options__button" type="button" onClick={duplicateProfile}>
                  复制
                </button>
                <button
                  className="options__button options__button--danger"
                  disabled={!isExistingDraft}
                  type="button"
                  onClick={() => void removeProfile()}
                >
                  删除
                </button>
              </div>
            </div>

            <div className="options__presets" aria-label="供应商预设">
              {PROVIDER_PRESETS.map((preset) => (
                <button
                  className={`options__preset ${draft.presetId === preset.id ? "options__preset--active" : ""}`}
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                >
                  {preset.name}
                </button>
              ))}
            </div>

            <div className="options__grid">
              <label>
                <span>配置名称</span>
                <input
                  aria-label="配置名称"
                  disabled={isLoading || isSaving}
                  value={draft.name}
                  onChange={(event) => updateDraft("name", event.target.value)}
                />
              </label>

              <label>
                <span>备注</span>
                <input
                  aria-label="备注"
                  disabled={isLoading || isSaving}
                  placeholder="例如：公司专用账号"
                  value={draft.note}
                  onChange={(event) => updateDraft("note", event.target.value)}
                />
              </label>
            </div>

            <label>
              <span>baseURL</span>
              <input
                aria-label="baseURL"
                autoComplete="url"
                disabled={isLoading || isSaving}
                placeholder={baseURLPlaceholder(draft)}
                value={draft.baseURL}
                onChange={(event) => updateDraft("baseURL", event.target.value)}
              />
            </label>

            {draftRequiresModel ? (
              <label>
                <span>model</span>
                <input
                  aria-label="model"
                  autoComplete="off"
                  disabled={isLoading || isSaving}
                  placeholder="gpt-4.1-mini"
                  value={draft.model}
                  onChange={(event) => updateDraft("model", event.target.value)}
                />
              </label>
            ) : null}

            <label>
              <span>apiKey</span>
              <input
                aria-label="apiKey"
                autoComplete="off"
                disabled={isLoading || isSaving}
                placeholder={apiKeyPlaceholder(draft)}
                type="password"
                value={draft.apiKey}
                onChange={(event) => updateDraft("apiKey", event.target.value)}
              />
            </label>

            <div className="options__actions">
              <button className="options__button options__button--primary" disabled={isSaving}>
                {isSaving ? "保存中..." : "保存配置"}
              </button>
              <button
                className="options__button"
                disabled={isSaving}
                type="button"
                onClick={() => void saveDraft(true)}
              >
                保存并设为当前
              </button>
              <button
                className="options__button"
                disabled={isSaving || isTesting}
                type="button"
                onClick={() => void testConnection()}
              >
                {isTesting ? "测试中..." : "测试连接"}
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
        </div>

        <footer className="options__footer">
          <p className={`options__message options__message--${message.tone}`} role="status">
            {message.text}
          </p>
          <span className="options__version">v{APP_VERSION}</span>
        </footer>
      </section>
    </main>
  );
}
