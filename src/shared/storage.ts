import type { TranslatorProfile, TranslatorSettings } from "./types";
import { KIMI_BASE_URL, KIMI_LEGACY_BASE_URLS } from "./providerPresets";

const SETTINGS_KEY = "settings";
const CACHE_PREFIX = "cache:";
const DEFAULT_SETTINGS: TranslatorSettings = {
  profiles: [],
  activeProfileId: null
};

interface LegacyTranslatorSettings {
  baseURL: string;
  model: string;
  apiKey: string;
}

export function cacheStorageKey(cacheKey: string): string {
  return `${CACHE_PREFIX}${cacheKey}`;
}

function isLegacySettings(value: unknown): value is LegacyTranslatorSettings {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.baseURL === "string" &&
    typeof candidate.model === "string" &&
    typeof candidate.apiKey === "string"
  );
}

function isTranslatorSettings(value: unknown): value is TranslatorSettings {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Partial<TranslatorSettings>;
  return Array.isArray(candidate.profiles);
}

function migrateLegacySettings(legacy: LegacyTranslatorSettings): TranslatorSettings {
  if (!legacy.baseURL && !legacy.model && !legacy.apiKey) return DEFAULT_SETTINGS;

  const now = Date.now();
  const profile: TranslatorProfile = {
    id: "profile-legacy",
    name: "默认配置",
    providerType: "openai-compatible",
    presetId: "custom",
    baseURL: legacy.baseURL,
    model: legacy.model,
    apiKey: legacy.apiKey,
    note: "由旧版单配置自动迁移",
    createdAt: now,
    updatedAt: now
  };

  return {
    profiles: [profile],
    activeProfileId: profile.id
  };
}

function normalizeStoredProfile(profile: TranslatorProfile): TranslatorProfile {
  if (
    profile.presetId === "kimi-global" &&
    KIMI_LEGACY_BASE_URLS.some((baseURL) => baseURL === profile.baseURL)
  ) {
    return {
      ...profile,
      baseURL: KIMI_BASE_URL,
      note:
        !profile.note || profile.note === "Kimi international endpoint"
          ? "Kimi API endpoint"
          : profile.note
    };
  }

  return profile;
}

function normalizeStoredSettings(stored: TranslatorSettings): TranslatorSettings {
  const profiles = stored.profiles.map(normalizeStoredProfile);
  const activeProfileId =
    profiles.find((profile) => profile.id === stored.activeProfileId)?.id ??
    profiles[0]?.id ??
    null;

  return {
    profiles,
    activeProfileId
  };
}

export function activeTranslatorProfile(settings: TranslatorSettings): TranslatorProfile | undefined {
  return (
    settings.profiles.find((profile) => profile.id === settings.activeProfileId) ??
    settings.profiles[0]
  );
}

export async function getTranslatorSettings(): Promise<TranslatorSettings> {
  const result = await chrome.storage.local.get({ [SETTINGS_KEY]: DEFAULT_SETTINGS });
  const stored = result[SETTINGS_KEY] as unknown;

  if (isTranslatorSettings(stored)) {
    const normalized = normalizeStoredSettings(stored);
    if (JSON.stringify(normalized) !== JSON.stringify(stored)) {
      await saveTranslatorSettings(normalized);
    }

    return normalized;
  }

  if (isLegacySettings(stored)) {
    const migrated = migrateLegacySettings(stored);
    await saveTranslatorSettings(migrated);
    return migrated;
  }

  return DEFAULT_SETTINGS;
}

export async function saveTranslatorSettings(settings: TranslatorSettings): Promise<void> {
  const activeProfileId =
    settings.profiles.find((profile) => profile.id === settings.activeProfileId)?.id ??
    settings.profiles[0]?.id ??
    null;

  await chrome.storage.local.set({
    [SETTINGS_KEY]: {
      profiles: settings.profiles,
      activeProfileId
    } satisfies TranslatorSettings
  });
}

export async function getActiveTranslatorProfile(): Promise<TranslatorProfile | undefined> {
  return activeTranslatorProfile(await getTranslatorSettings());
}

export async function setActiveTranslatorProfile(profileId: string): Promise<TranslatorSettings> {
  const settings = await getTranslatorSettings();
  if (!settings.profiles.some((profile) => profile.id === profileId)) return settings;

  const nextSettings = { ...settings, activeProfileId: profileId };
  await saveTranslatorSettings(nextSettings);
  return nextSettings;
}

export async function upsertTranslatorProfile(profile: TranslatorProfile): Promise<TranslatorSettings> {
  const settings = await getTranslatorSettings();
  const existingIndex = settings.profiles.findIndex((item) => item.id === profile.id);
  const nextProfiles = [...settings.profiles];
  const now = Date.now();
  const nextProfile = {
    ...profile,
    updatedAt: now,
    createdAt: profile.createdAt || now
  };

  if (existingIndex >= 0) nextProfiles[existingIndex] = nextProfile;
  else nextProfiles.push(nextProfile);

  const nextSettings = {
    profiles: nextProfiles,
    activeProfileId: settings.activeProfileId ?? nextProfile.id
  };
  await saveTranslatorSettings(nextSettings);
  return nextSettings;
}

export async function deleteTranslatorProfile(profileId: string): Promise<TranslatorSettings> {
  const settings = await getTranslatorSettings();
  const nextProfiles = settings.profiles.filter((profile) => profile.id !== profileId);
  const nextSettings = {
    profiles: nextProfiles,
    activeProfileId:
      settings.activeProfileId === profileId
        ? nextProfiles[0]?.id ?? null
        : settings.activeProfileId
  };

  await saveTranslatorSettings(nextSettings);
  return nextSettings;
}

export async function clearTranslationCache(): Promise<void> {
  const allItems = await chrome.storage.local.get(null);
  const cacheKeys = Object.keys(allItems).filter((key) => key.startsWith(CACHE_PREFIX));
  await chrome.storage.local.remove(cacheKeys);
}
