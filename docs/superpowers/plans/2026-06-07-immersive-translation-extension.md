# Chrome 沉浸式翻译插件 v1 Implementation Plan

> **给 agentic workers：** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**目标:** 构建一个本地可加载的 Chrome Extension Manifest V3 插件，用户点击后在当前外文网页中按视口懒翻译正文，并把中文译文插入原文段落下方。

**架构:** popup 只负责当前页操作和状态入口，options 负责保存 OpenAI-compatible API 配置。background service worker 负责注入 content script、申请 provider host 权限、执行翻译请求和读写缓存；content script 负责扫描可读文本、懒加载队列、译文插入和页面内状态胶囊。

**技术栈:** TypeScript, Vite, React, esbuild, Vitest, Testing Library, Chrome Extension Manifest V3, `chrome.storage`, `chrome.scripting`, `chrome.permissions`

---

## 文件

### 新建

- `package.json`：npm scripts、运行依赖和开发依赖。
- `tsconfig.json`：TypeScript 严格模式配置。
- `vite.config.ts`：popup/options 的 React/Vite 构建和 Vitest 配置。
- `scripts/build-extension.mjs`：用 esbuild 把 background 和 content script 打成单文件，避免 content script 运行时依赖分块。
- `public/manifest.json`：Manifest V3 配置，使用 `activeTab`、`scripting`、`storage` 和 `optional_host_permissions`。
- `popup.html`、`options.html`：Vite HTML 入口。
- `src/test/setup.ts`：Testing Library 与 Chrome mock 测试初始化。
- `src/shared/types.ts`：设置、消息、状态、翻译结果等共享类型。
- `src/shared/hash.ts`：稳定文本 hash，用于缓存 key。
- `src/shared/storage.ts`：`chrome.storage.local` Promise 封装。
- `src/shared/permissions.ts`：把 `baseURL` 转换成 host permission pattern，并申请可选 host 权限。
- `src/background/provider.ts`：OpenAI-compatible Chat Completions provider。
- `src/background/cache.ts`：段落译文本地缓存。
- `src/background/index.ts`：service worker 消息路由、注入 content script、翻译批处理。
- `src/content/dom/textBlocks.ts`：正文候选块扫描与过滤。
- `src/content/dom/translationLayer.ts`：译文插入、隐藏、清除、失败状态渲染。
- `src/content/queue/translationQueue.ts`：并发控制、批处理、暂停恢复、失败重试。
- `src/content/toolbar/toolbar.ts`：页面右下角状态胶囊。
- `src/content/runtime.ts`：content script 总控，连接扫描、队列、toolbar 和消息监听。
- `src/content/index.ts`：content script 入口，保证重复注入安全。
- `src/popup/main.tsx`、`src/popup/Popup.tsx`、`src/popup/Popup.css`：popup UI。
- `src/options/main.tsx`、`src/options/Options.tsx`、`src/options/Options.css`：options UI。
- `README.md`：本地安装、构建、加载 unpacked extension 和手动验证说明。

### 修改

- `.gitignore`：保持 `.superpowers/`、`node_modules/`、`dist/`、环境文件不入库。

---

## 任务 1：项目骨架、构建和 manifest

**文件:**

- 新建: `package.json`
- 新建: `tsconfig.json`
- 新建: `vite.config.ts`
- 新建: `scripts/build-extension.mjs`
- 新建: `public/manifest.json`
- 新建: `popup.html`
- 新建: `options.html`
- 新建: `src/test/setup.ts`
- 修改: `.gitignore`

- [ ] **步骤 1：安装基础依赖**

运行：

```bash
npm init -y
npm install react react-dom
npm install -D typescript vite @vitejs/plugin-react esbuild vitest jsdom @testing-library/react @testing-library/jest-dom @testing-library/user-event @types/chrome @types/react @types/react-dom
npm pkg set type="module"
npm pkg set scripts.dev="vite --host 127.0.0.1"
npm pkg set scripts.build="vite build && node scripts/build-extension.mjs"
npm pkg set scripts.test="vitest run"
npm pkg set scripts.typecheck="tsc --noEmit"
```

预期：`package.json` 包含 `dev`、`build`、`test`、`typecheck` 四个 scripts。

- [ ] **步骤 2：写入 TypeScript 配置**

创建 `tsconfig.json`：

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "useDefineForClassFields": true,
    "lib": ["DOM", "DOM.Iterable", "ES2022"],
    "allowJs": false,
    "skipLibCheck": true,
    "esModuleInterop": true,
    "allowSyntheticDefaultImports": true,
    "strict": true,
    "forceConsistentCasingInFileNames": true,
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true,
    "jsx": "react-jsx",
    "types": ["chrome", "vitest/globals"]
  },
  "include": ["src", "vite.config.ts", "scripts"]
}
```

- [ ] **步骤 3：配置 Vite 和 Vitest**

创建 `vite.config.ts`：

```ts
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  build: {
    emptyOutDir: true,
    rollupOptions: {
      input: {
        popup: resolve(__dirname, "popup.html"),
        options: resolve(__dirname, "options.html")
      }
    }
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["src/test/setup.ts"],
    css: true
  }
});
```

- [ ] **步骤 4：配置 background/content 单文件构建**

创建 `scripts/build-extension.mjs`：

```js
import * as esbuild from "esbuild";

const common = {
  bundle: true,
  sourcemap: true,
  target: "chrome120",
  logLevel: "info"
};

await esbuild.build({
  ...common,
  entryPoints: ["src/background/index.ts"],
  outfile: "dist/assets/background.js",
  format: "esm"
});

await esbuild.build({
  ...common,
  entryPoints: ["src/content/index.ts"],
  outfile: "dist/assets/content.js",
  format: "iife"
});
```

预期：`npm run build` 后 `dist/assets/background.js` 和 `dist/assets/content.js` 都是独立文件。

- [ ] **步骤 5：写入 Manifest V3**

创建 `public/manifest.json`：

```json
{
  "manifest_version": 3,
  "name": "Enzyme Immersive Translator",
  "description": "Translate readable foreign-language web pages into Chinese below each source paragraph.",
  "version": "0.1.0",
  "action": {
    "default_title": "沉浸式翻译",
    "default_popup": "popup.html"
  },
  "options_page": "options.html",
  "background": {
    "service_worker": "assets/background.js",
    "type": "module"
  },
  "permissions": ["activeTab", "scripting", "storage"],
  "optional_host_permissions": ["https://*/*", "http://*/*"]
}
```

预期：安装时不请求 `<all_urls>` 常驻权限；provider host 权限在 options 保存 `baseURL` 时运行时申请。

- [ ] **步骤 6：创建 HTML 入口**

创建 `popup.html`：

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>沉浸式翻译</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/popup/main.tsx"></script>
  </body>
</html>
```

创建 `options.html`：

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>沉浸式翻译设置</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/options/main.tsx"></script>
  </body>
</html>
```

- [ ] **步骤 7：创建测试初始化文件**

创建 `src/test/setup.ts`：

```ts
import "@testing-library/jest-dom/vitest";

const storageData = new Map<string, unknown>();

globalThis.chrome = {
  storage: {
    local: {
      async get(keys?: string | string[] | Record<string, unknown> | null) {
        if (!keys) return Object.fromEntries(storageData);
        if (typeof keys === "string") return { [keys]: storageData.get(keys) };
        if (Array.isArray(keys)) {
          return Object.fromEntries(keys.map((key) => [key, storageData.get(key)]));
        }
        return Object.fromEntries(
          Object.entries(keys).map(([key, fallback]) => [
            key,
            storageData.has(key) ? storageData.get(key) : fallback
          ])
        );
      },
      async set(items: Record<string, unknown>) {
        for (const [key, value] of Object.entries(items)) storageData.set(key, value);
      },
      async remove(keys: string | string[]) {
        for (const key of Array.isArray(keys) ? keys : [keys]) storageData.delete(key);
      },
      async clear() {
        storageData.clear();
      }
    }
  },
  permissions: {
    async request() {
      return true;
    }
  },
  runtime: {
    async sendMessage() {
      return undefined;
    },
    onMessage: {
      addListener() {}
    },
    openOptionsPage() {}
  },
  tabs: {
    async query() {
      return [];
    },
    async sendMessage() {
      return undefined;
    }
  },
  scripting: {
    async executeScript() {
      return [];
    }
  }
} as unknown as typeof chrome;
```

- [ ] **步骤 8：运行基础验证**

运行：

```bash
npm run typecheck
npm run test
npm run build
```

预期：`typecheck` 通过；`test` 暂时显示没有测试或通过；`build` 生成 `dist/manifest.json`、`dist/popup.html`、`dist/options.html`、`dist/assets/background.js`、`dist/assets/content.js`。

- [ ] **提交**

```bash
git add package.json package-lock.json tsconfig.json vite.config.ts scripts/build-extension.mjs public/manifest.json popup.html options.html src/test/setup.ts .gitignore
git commit -m "chore: scaffold extension build"
```

---

## 任务 2：共享类型、存储、hash 和 provider 权限

**文件:**

- 新建: `src/shared/types.ts`
- 新建: `src/shared/hash.ts`
- 新建: `src/shared/storage.ts`
- 新建: `src/shared/permissions.ts`
- 测试: `src/shared/hash.test.ts`
- 测试: `src/shared/storage.test.ts`
- 测试: `src/shared/permissions.test.ts`

- [ ] **步骤 1：先写 hash 测试**

创建 `src/shared/hash.test.ts`：

```ts
import { describe, expect, it } from "vitest";
import { hashText, normalizeForHash } from "./hash";

describe("hashText", () => {
  it("normalizes whitespace before hashing", () => {
    expect(hashText("Hello   world")).toBe(hashText("Hello world"));
  });

  it("returns different hashes for different text", () => {
    expect(hashText("Hello world")).not.toBe(hashText("Hello translator"));
  });
});

describe("normalizeForHash", () => {
  it("trims and collapses whitespace", () => {
    expect(normalizeForHash("  A\n\nB\tC  ")).toBe("A B C");
  });
});
```

运行：

```bash
npm run test -- src/shared/hash.test.ts
```

预期：失败，提示找不到 `./hash`。

- [ ] **步骤 2：实现 hash**

创建 `src/shared/hash.ts`：

```ts
export function normalizeForHash(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}

export function hashText(input: string): string {
  const normalized = normalizeForHash(input);
  let hash = 0x811c9dc5;

  for (let index = 0; index < normalized.length; index += 1) {
    hash ^= normalized.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }

  return (hash >>> 0).toString(16).padStart(8, "0");
}
```

运行：

```bash
npm run test -- src/shared/hash.test.ts
```

预期：通过。

- [ ] **步骤 3：写共享类型**

创建 `src/shared/types.ts`：

```ts
export const TARGET_LANGUAGE = "zh-CN";

export type TranslationStatus = "idle" | "missing-config" | "running" | "paused" | "complete" | "partial-failure";

export interface TranslatorSettings {
  baseURL: string;
  model: string;
  apiKey: string;
}

export interface TranslationCacheEntry {
  key: string;
  pageUrl: string;
  sourceHash: string;
  sourceText: string;
  translatedText: string;
  targetLang: typeof TARGET_LANGUAGE;
  model: string;
  createdAt: number;
}

export interface RuntimeStatus {
  status: TranslationStatus;
  total: number;
  translated: number;
  failed: number;
  hidden: boolean;
}

export interface TranslationBatchItem {
  id: string;
  sourceText: string;
}

export interface TranslationBatchRequest {
  pageUrl: string;
  items: TranslationBatchItem[];
}

export interface TranslationBatchResult {
  id: string;
  sourceText: string;
  translatedText?: string;
  error?: string;
  fromCache: boolean;
}

export type BackgroundRequest =
  | { type: "ENZYME_START_ACTIVE_TAB" }
  | { type: "ENZYME_TRANSLATE_BATCH"; payload: TranslationBatchRequest }
  | { type: "ENZYME_CLEAR_CACHE" };

export type ContentRequest =
  | { type: "ENZYME_START_TRANSLATION" }
  | { type: "ENZYME_PAUSE_TRANSLATION" }
  | { type: "ENZYME_RESUME_TRANSLATION" }
  | { type: "ENZYME_CLEAR_TRANSLATIONS" }
  | { type: "ENZYME_RETRY_FAILED" }
  | { type: "ENZYME_GET_STATUS" };
```

- [ ] **步骤 4：写 storage 测试**

创建 `src/shared/storage.test.ts`：

```ts
import { beforeEach, describe, expect, it } from "vitest";
import { clearTranslationCache, getTranslatorSettings, saveTranslatorSettings } from "./storage";

describe("translator settings storage", () => {
  beforeEach(async () => {
    await chrome.storage.local.clear();
  });

  it("returns empty defaults before setup", async () => {
    await expect(getTranslatorSettings()).resolves.toEqual({
      baseURL: "",
      model: "",
      apiKey: ""
    });
  });

  it("saves and loads settings", async () => {
    await saveTranslatorSettings({
      baseURL: "https://api.openai.com/v1",
      model: "gpt-4.1-mini",
      apiKey: "sk-test"
    });

    await expect(getTranslatorSettings()).resolves.toEqual({
      baseURL: "https://api.openai.com/v1",
      model: "gpt-4.1-mini",
      apiKey: "sk-test"
    });
  });

  it("removes cache namespace", async () => {
    await chrome.storage.local.set({
      "cache:a": "one",
      "cache:b": "two",
      settings: { baseURL: "x", model: "y", apiKey: "z" }
    });

    await clearTranslationCache();

    await expect(chrome.storage.local.get(null)).resolves.toEqual({
      settings: { baseURL: "x", model: "y", apiKey: "z" }
    });
  });
});
```

运行：

```bash
npm run test -- src/shared/storage.test.ts
```

预期：失败，提示找不到 `./storage`。

- [ ] **步骤 5：实现 storage**

创建 `src/shared/storage.ts`：

```ts
import type { TranslatorSettings } from "./types";

const SETTINGS_KEY = "settings";
const CACHE_PREFIX = "cache:";

export function cacheStorageKey(cacheKey: string): string {
  return `${CACHE_PREFIX}${cacheKey}`;
}

export async function getTranslatorSettings(): Promise<TranslatorSettings> {
  const result = await chrome.storage.local.get({
    [SETTINGS_KEY]: { baseURL: "", model: "", apiKey: "" }
  });

  return result[SETTINGS_KEY] as TranslatorSettings;
}

export async function saveTranslatorSettings(settings: TranslatorSettings): Promise<void> {
  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
}

export async function clearTranslationCache(): Promise<void> {
  const allItems = await chrome.storage.local.get(null);
  const cacheKeys = Object.keys(allItems).filter((key) => key.startsWith(CACHE_PREFIX));
  await chrome.storage.local.remove(cacheKeys);
}
```

运行：

```bash
npm run test -- src/shared/storage.test.ts
```

预期：通过。

- [ ] **步骤 6：写权限 helper 测试**

创建 `src/shared/permissions.test.ts`：

```ts
import { describe, expect, it, vi } from "vitest";
import { hostPatternFromBaseURL, requestProviderHostPermission } from "./permissions";

describe("hostPatternFromBaseURL", () => {
  it("converts https baseURL to origin wildcard", () => {
    expect(hostPatternFromBaseURL("https://api.openai.com/v1")).toBe("https://api.openai.com/*");
  });

  it("keeps explicit port", () => {
    expect(hostPatternFromBaseURL("http://localhost:8787/v1")).toBe("http://localhost:8787/*");
  });
});

describe("requestProviderHostPermission", () => {
  it("requests host access for the configured provider", async () => {
    const spy = vi.spyOn(chrome.permissions, "request");
    await expect(requestProviderHostPermission("https://api.openai.com/v1")).resolves.toBe(true);
    expect(spy).toHaveBeenCalledWith({ origins: ["https://api.openai.com/*"] });
  });
});
```

运行：

```bash
npm run test -- src/shared/permissions.test.ts
```

预期：失败，提示找不到 `./permissions`。

- [ ] **步骤 7：实现权限 helper**

创建 `src/shared/permissions.ts`：

```ts
export function hostPatternFromBaseURL(baseURL: string): string {
  const url = new URL(baseURL);
  return `${url.protocol}//${url.host}/*`;
}

export async function requestProviderHostPermission(baseURL: string): Promise<boolean> {
  return chrome.permissions.request({
    origins: [hostPatternFromBaseURL(baseURL)]
  });
}
```

运行：

```bash
npm run test -- src/shared
npm run typecheck
```

预期：测试和类型检查都通过。

- [ ] **提交**

```bash
git add src/shared src/test/setup.ts
git commit -m "feat: add shared extension primitives"
```

---

## 任务 3：background provider、缓存和翻译批处理

**文件:**

- 新建: `src/background/provider.ts`
- 新建: `src/background/cache.ts`
- 新建: `src/background/index.ts`
- 测试: `src/background/provider.test.ts`
- 测试: `src/background/cache.test.ts`

- [ ] **步骤 1：写 provider 测试**

创建 `src/background/provider.test.ts`：

```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { translateWithOpenAICompatible } from "./provider";

describe("translateWithOpenAICompatible", () => {
  afterEach(() => {
    vi.restoreAllMocks();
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

  it("throws a readable error when provider response is invalid", async () => {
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
});
```

运行：

```bash
npm run test -- src/background/provider.test.ts
```

预期：失败，提示找不到 `./provider`。

- [ ] **步骤 2：实现 provider**

创建 `src/background/provider.ts`：

```ts
import type { TranslatorSettings } from "../shared/types";

interface ChatCompletionResponse {
  choices?: Array<{ message?: { content?: string } }>;
}

function completionURL(baseURL: string): string {
  return `${baseURL.replace(/\/$/, "")}/chat/completions`;
}

export async function translateWithOpenAICompatible(
  settings: TranslatorSettings,
  texts: string[]
): Promise<string[]> {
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

  const parsed = JSON.parse(content) as { translations?: string[] };
  if (!Array.isArray(parsed.translations) || parsed.translations.length !== texts.length) {
    throw new Error("Provider response translation count did not match request count");
  }

  return parsed.translations;
}
```

运行：

```bash
npm run test -- src/background/provider.test.ts
```

预期：通过。

- [ ] **步骤 3：写缓存测试**

创建 `src/background/cache.test.ts`：

```ts
import { beforeEach, describe, expect, it } from "vitest";
import { getCachedTranslation, putCachedTranslation, translationCacheKey } from "./cache";

describe("translation cache", () => {
  beforeEach(async () => {
    await chrome.storage.local.clear();
  });

  it("builds a stable key from page, text, target language, and model", () => {
    expect(
      translationCacheKey({
        pageUrl: "https://example.com/a",
        sourceText: "Hello world",
        targetLang: "zh-CN",
        model: "gpt-test"
      })
    ).toContain("https%3A%2F%2Fexample.com%2Fa:");
  });

  it("stores and retrieves cached translations", async () => {
    const key = translationCacheKey({
      pageUrl: "https://example.com/a",
      sourceText: "Hello world",
      targetLang: "zh-CN",
      model: "gpt-test"
    });

    await putCachedTranslation({
      key,
      pageUrl: "https://example.com/a",
      sourceHash: "hash",
      sourceText: "Hello world",
      translatedText: "你好，世界",
      targetLang: "zh-CN",
      model: "gpt-test",
      createdAt: 1
    });

    await expect(getCachedTranslation(key)).resolves.toMatchObject({
      translatedText: "你好，世界"
    });
  });
});
```

- [ ] **步骤 4：实现缓存**

创建 `src/background/cache.ts`：

```ts
import { cacheStorageKey } from "../shared/storage";
import { hashText } from "../shared/hash";
import type { TranslationCacheEntry } from "../shared/types";

export function translationCacheKey(input: {
  pageUrl: string;
  sourceText: string;
  targetLang: "zh-CN";
  model: string;
}): string {
  return `${encodeURIComponent(input.pageUrl)}:${hashText(input.sourceText)}:${input.targetLang}:${input.model}`;
}

export async function getCachedTranslation(key: string): Promise<TranslationCacheEntry | undefined> {
  const result = await chrome.storage.local.get(cacheStorageKey(key));
  return result[cacheStorageKey(key)] as TranslationCacheEntry | undefined;
}

export async function putCachedTranslation(entry: TranslationCacheEntry): Promise<void> {
  await chrome.storage.local.set({ [cacheStorageKey(entry.key)]: entry });
}
```

运行：

```bash
npm run test -- src/background/cache.test.ts
```

预期：通过。

- [ ] **步骤 5：实现 background 消息路由**

创建 `src/background/index.ts`：

```ts
import { translationCacheKey, getCachedTranslation, putCachedTranslation } from "./cache";
import { translateWithOpenAICompatible } from "./provider";
import { hashText } from "../shared/hash";
import { getTranslatorSettings, clearTranslationCache } from "../shared/storage";
import { TARGET_LANGUAGE, type BackgroundRequest, type TranslationBatchResult } from "../shared/types";

async function activeTab(): Promise<chrome.tabs.Tab> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error("No active tab is available");
  return tab;
}

async function startActiveTab(): Promise<void> {
  const tab = await activeTab();
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ["assets/content.js"]
  });
  await chrome.tabs.sendMessage(tab.id, { type: "ENZYME_START_TRANSLATION" });
}

async function translateBatch(payload: Extract<BackgroundRequest, { type: "ENZYME_TRANSLATE_BATCH" }>["payload"]): Promise<TranslationBatchResult[]> {
  const settings = await getTranslatorSettings();
  if (!settings.baseURL || !settings.model || !settings.apiKey) {
    return payload.items.map((item) => ({
      id: item.id,
      sourceText: item.sourceText,
      error: "missing-config",
      fromCache: false
    }));
  }

  const results: TranslationBatchResult[] = [];
  const misses: typeof payload.items = [];

  for (const item of payload.items) {
    const key = translationCacheKey({
      pageUrl: payload.pageUrl,
      sourceText: item.sourceText,
      targetLang: TARGET_LANGUAGE,
      model: settings.model
    });
    const cached = await getCachedTranslation(key);
    if (cached) {
      results.push({ id: item.id, sourceText: item.sourceText, translatedText: cached.translatedText, fromCache: true });
    } else {
      misses.push(item);
    }
  }

  if (misses.length > 0) {
    try {
      const translated = await translateWithOpenAICompatible(settings, misses.map((item) => item.sourceText));
      for (let index = 0; index < misses.length; index += 1) {
        const item = misses[index];
        const translatedText = translated[index];
        const key = translationCacheKey({
          pageUrl: payload.pageUrl,
          sourceText: item.sourceText,
          targetLang: TARGET_LANGUAGE,
          model: settings.model
        });
        await putCachedTranslation({
          key,
          pageUrl: payload.pageUrl,
          sourceHash: hashText(item.sourceText),
          sourceText: item.sourceText,
          translatedText,
          targetLang: TARGET_LANGUAGE,
          model: settings.model,
          createdAt: Date.now()
        });
        results.push({ id: item.id, sourceText: item.sourceText, translatedText, fromCache: false });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown-provider-error";
      results.push(...misses.map((item) => ({ id: item.id, sourceText: item.sourceText, error: message, fromCache: false })));
    }
  }

  return payload.items.map((item) => results.find((result) => result.id === item.id) ?? {
    id: item.id,
    sourceText: item.sourceText,
    error: "missing-translation-result",
    fromCache: false
  });
}

chrome.runtime.onMessage.addListener((message: BackgroundRequest, _sender, sendResponse) => {
  void (async () => {
    if (message.type === "ENZYME_START_ACTIVE_TAB") {
      await startActiveTab();
      sendResponse({ ok: true });
      return;
    }

    if (message.type === "ENZYME_TRANSLATE_BATCH") {
      sendResponse({ ok: true, results: await translateBatch(message.payload) });
      return;
    }

    if (message.type === "ENZYME_CLEAR_CACHE") {
      await clearTranslationCache();
      sendResponse({ ok: true });
    }
  })().catch((error) => {
    sendResponse({ ok: false, error: error instanceof Error ? error.message : "unknown-error" });
  });

  return true;
});
```

- [ ] **步骤 6：运行 background 验证**

运行：

```bash
npm run test -- src/background
npm run typecheck
npm run build
```

预期：测试、类型检查、构建都通过。

- [ ] **提交**

```bash
git add src/background src/shared package.json package-lock.json
git commit -m "feat: add background translation provider"
```

---

## 任务 4：content DOM 扫描和译文插入

**文件:**

- 新建: `src/content/dom/textBlocks.ts`
- 新建: `src/content/dom/translationLayer.ts`
- 测试: `src/content/dom/textBlocks.test.ts`
- 测试: `src/content/dom/translationLayer.test.ts`

- [ ] **步骤 1：写正文扫描测试**

创建 `src/content/dom/textBlocks.test.ts`：

```ts
import { describe, expect, it } from "vitest";
import { collectTextBlocks } from "./textBlocks";

describe("collectTextBlocks", () => {
  it("collects readable paragraph text", () => {
    document.body.innerHTML = `<article><p>This is a long readable paragraph with enough words to translate.</p></article>`;

    const blocks = collectTextBlocks(document.body);

    expect(blocks).toHaveLength(1);
    expect(blocks[0].text).toContain("long readable paragraph");
  });

  it("skips form fields and code blocks", () => {
    document.body.innerHTML = `
      <p>This is a long readable paragraph with enough words to translate.</p>
      <textarea>This private draft should not be translated.</textarea>
      <pre>const secret = "code";</pre>
      <code>inlineCode()</code>
    `;

    const blocks = collectTextBlocks(document.body);

    expect(blocks).toHaveLength(1);
  });
});
```

- [ ] **步骤 2：实现正文扫描**

创建 `src/content/dom/textBlocks.ts`：

```ts
export interface TextBlock {
  id: string;
  element: HTMLElement;
  text: string;
}

const BLOCK_SELECTOR = "p, li, blockquote, h1, h2, h3, h4, h5, h6, dd, dt";
const SKIP_SELECTOR = "input, textarea, select, button, pre, code, script, style, [contenteditable='true'], [contenteditable='']";

function isVisible(element: HTMLElement): boolean {
  const style = window.getComputedStyle(element);
  return style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0";
}

function readableText(element: HTMLElement): string {
  return element.innerText.replace(/\s+/g, " ").trim();
}

function shouldTranslate(element: HTMLElement, text: string): boolean {
  if (element.closest(SKIP_SELECTOR)) return false;
  if (!isVisible(element)) return false;
  if (text.length < 40) return false;
  if (/^[\d\s.,:;!?()[\]'"-]+$/.test(text)) return false;
  if (element.dataset.enzymeTranslated === "true") return false;
  return true;
}

export function collectTextBlocks(root: ParentNode): TextBlock[] {
  return Array.from(root.querySelectorAll<HTMLElement>(BLOCK_SELECTOR))
    .map((element, index) => ({ id: `block-${index}-${Date.now()}`, element, text: readableText(element) }))
    .filter((block) => shouldTranslate(block.element, block.text));
}
```

运行：

```bash
npm run test -- src/content/dom/textBlocks.test.ts
```

预期：通过。

- [ ] **步骤 3：写译文插入测试**

创建 `src/content/dom/translationLayer.test.ts`：

```ts
import { describe, expect, it } from "vitest";
import { clearTranslations, injectTranslation, markTranslationError, setTranslationsHidden } from "./translationLayer";

describe("translationLayer", () => {
  it("inserts translation below source element", () => {
    document.body.innerHTML = `<p id="source">This is a long readable paragraph with enough words to translate.</p>`;
    const source = document.querySelector("#source") as HTMLElement;

    injectTranslation(source, "你好，世界");

    expect(source.nextElementSibling).toHaveTextContent("你好，世界");
    expect(source.nextElementSibling).toHaveAttribute("data-enzyme-translation", "true");
  });

  it("hides and clears translations", () => {
    document.body.innerHTML = `<p id="source">This is a long readable paragraph with enough words to translate.</p>`;
    const source = document.querySelector("#source") as HTMLElement;
    injectTranslation(source, "你好，世界");

    setTranslationsHidden(true);
    expect(source.nextElementSibling).toHaveAttribute("hidden");

    clearTranslations();
    expect(document.querySelector("[data-enzyme-translation]")).toBeNull();
  });

  it("shows paragraph-level error", () => {
    document.body.innerHTML = `<p id="source">This is a long readable paragraph with enough words to translate.</p>`;
    const source = document.querySelector("#source") as HTMLElement;

    markTranslationError(source, "Provider failed");

    expect(source.nextElementSibling).toHaveTextContent("翻译失败");
  });
});
```

- [ ] **步骤 4：实现译文插入层**

创建 `src/content/dom/translationLayer.ts`：

```ts
function translationNode(text: string): HTMLDivElement {
  const node = document.createElement("div");
  node.dataset.enzymeTranslation = "true";
  node.textContent = text;
  node.style.cssText = [
    "margin: 0.35em 0 0.9em",
    "padding-left: 0.75em",
    "border-left: 3px solid #93c5fd",
    "color: #1d4ed8",
    "font-size: 0.95em",
    "line-height: 1.65"
  ].join(";");
  return node;
}

export function injectTranslation(source: HTMLElement, translatedText: string): void {
  source.dataset.enzymeTranslated = "true";
  const existing = source.nextElementSibling;
  if (existing instanceof HTMLElement && existing.dataset.enzymeTranslation === "true") {
    existing.textContent = translatedText;
    existing.removeAttribute("hidden");
    return;
  }
  source.insertAdjacentElement("afterend", translationNode(translatedText));
}

export function markTranslationError(source: HTMLElement, message: string): void {
  const node = translationNode(`翻译失败：${message}`);
  node.dataset.enzymeTranslationError = "true";
  source.insertAdjacentElement("afterend", node);
}

export function setTranslationsHidden(hidden: boolean): void {
  for (const node of document.querySelectorAll<HTMLElement>("[data-enzyme-translation='true']")) {
    if (hidden) node.setAttribute("hidden", "");
    else node.removeAttribute("hidden");
  }
}

export function clearTranslations(): void {
  for (const node of document.querySelectorAll("[data-enzyme-translation='true']")) node.remove();
  for (const source of document.querySelectorAll<HTMLElement>("[data-enzyme-translated='true']")) {
    delete source.dataset.enzymeTranslated;
  }
}
```

运行：

```bash
npm run test -- src/content/dom
npm run typecheck
```

预期：通过。

- [ ] **提交**

```bash
git add src/content/dom
git commit -m "feat: add content text extraction"
```

---

## 任务 5：翻译队列、视口懒加载和状态胶囊

**文件:**

- 新建: `src/content/queue/translationQueue.ts`
- 新建: `src/content/toolbar/toolbar.ts`
- 测试: `src/content/queue/translationQueue.test.ts`
- 测试: `src/content/toolbar/toolbar.test.ts`

- [ ] **步骤 1：写队列测试**

创建 `src/content/queue/translationQueue.test.ts`：

```ts
import { describe, expect, it, vi } from "vitest";
import { TranslationQueue } from "./translationQueue";

describe("TranslationQueue", () => {
  it("processes items in batches and updates callbacks", async () => {
    const onResult = vi.fn();
    const queue = new TranslationQueue({
      batchSize: 2,
      concurrency: 1,
      translate: async (items) =>
        items.map((item) => ({
          id: item.id,
          sourceText: item.sourceText,
          translatedText: `zh:${item.sourceText}`,
          fromCache: false
        })),
      onResult,
      onStatus: vi.fn()
    });

    queue.enqueue({ id: "a", sourceText: "Hello A" });
    queue.enqueue({ id: "b", sourceText: "Hello B" });
    await queue.flushForTests();

    expect(onResult).toHaveBeenCalledTimes(2);
  });

  it("does not process while paused", async () => {
    const translate = vi.fn();
    const queue = new TranslationQueue({
      batchSize: 2,
      concurrency: 1,
      translate,
      onResult: vi.fn(),
      onStatus: vi.fn()
    });

    queue.pause();
    queue.enqueue({ id: "a", sourceText: "Hello A" });
    await queue.flushForTests();

    expect(translate).not.toHaveBeenCalled();
  });
});
```

- [ ] **步骤 2：实现队列**

创建 `src/content/queue/translationQueue.ts`：

```ts
import type { RuntimeStatus, TranslationBatchItem, TranslationBatchResult } from "../../shared/types";

interface QueueOptions {
  batchSize: number;
  concurrency: number;
  translate(items: TranslationBatchItem[]): Promise<TranslationBatchResult[]>;
  onResult(result: TranslationBatchResult): void;
  onStatus(status: RuntimeStatus): void;
}

export class TranslationQueue {
  private pending: TranslationBatchItem[] = [];
  private active = 0;
  private paused = false;
  private status: RuntimeStatus = { status: "idle", total: 0, translated: 0, failed: 0, hidden: false };

  constructor(private readonly options: QueueOptions) {}

  enqueue(item: TranslationBatchItem): void {
    if (this.pending.some((pending) => pending.id === item.id)) return;
    this.pending.push(item);
    this.status = { ...this.status, status: this.paused ? "paused" : "running", total: this.status.total + 1 };
    this.options.onStatus(this.status);
    void this.drain();
  }

  pause(): void {
    this.paused = true;
    this.status = { ...this.status, status: "paused" };
    this.options.onStatus(this.status);
  }

  resume(): void {
    this.paused = false;
    this.status = { ...this.status, status: "running" };
    this.options.onStatus(this.status);
    void this.drain();
  }

  async flushForTests(): Promise<void> {
    await this.drain();
  }

  private async drain(): Promise<void> {
    if (this.paused) return;
    while (this.active < this.options.concurrency && this.pending.length > 0) {
      const batch = this.pending.splice(0, this.options.batchSize);
      this.active += 1;
      try {
        const results = await this.options.translate(batch);
        for (const result of results) {
          this.options.onResult(result);
          this.status = {
            ...this.status,
            translated: result.translatedText ? this.status.translated + 1 : this.status.translated,
            failed: result.error ? this.status.failed + 1 : this.status.failed
          };
        }
      } finally {
        this.active -= 1;
        this.status = {
          ...this.status,
          status: this.pending.length === 0 && this.active === 0 ? (this.status.failed > 0 ? "partial-failure" : "complete") : "running"
        };
        this.options.onStatus(this.status);
      }
    }
  }
}
```

运行：

```bash
npm run test -- src/content/queue/translationQueue.test.ts
```

预期：通过。

- [ ] **步骤 3：写 toolbar 测试**

创建 `src/content/toolbar/toolbar.test.ts`：

```ts
import { describe, expect, it, vi } from "vitest";
import { createToolbar } from "./toolbar";

describe("createToolbar", () => {
  it("renders status capsule and exposes actions", () => {
    const toolbar = createToolbar({
      onPause: vi.fn(),
      onResume: vi.fn(),
      onClear: vi.fn(),
      onRetry: vi.fn(),
      onToggleHidden: vi.fn()
    });

    toolbar.update({ status: "running", total: 10, translated: 3, failed: 0, hidden: false });

    expect(document.body).toHaveTextContent("翻译中");
    expect(document.body).toHaveTextContent("3/10");
  });
});
```

- [ ] **步骤 4：实现 toolbar**

创建 `src/content/toolbar/toolbar.ts`：

```ts
import type { RuntimeStatus } from "../../shared/types";

interface ToolbarActions {
  onPause(): void;
  onResume(): void;
  onClear(): void;
  onRetry(): void;
  onToggleHidden(): void;
}

function label(status: RuntimeStatus): string {
  if (status.status === "running") return "翻译中";
  if (status.status === "paused") return "已暂停";
  if (status.status === "complete") return "已完成";
  if (status.status === "partial-failure") return `失败 ${status.failed}`;
  if (status.status === "missing-config") return "未配置";
  return "待翻译";
}

export function createToolbar(actions: ToolbarActions): { update(status: RuntimeStatus): void; remove(): void } {
  const root = document.createElement("div");
  root.dataset.enzymeToolbar = "true";
  root.style.cssText = [
    "position: fixed",
    "right: 16px",
    "bottom: 16px",
    "z-index: 2147483647",
    "font: 13px/1.4 system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    "color: white",
    "background: #111827",
    "border-radius: 999px",
    "box-shadow: 0 8px 24px rgba(15,23,42,.22)",
    "padding: 9px 12px",
    "cursor: pointer"
  ].join(";");
  document.body.appendChild(root);

  let expanded = false;
  let currentStatus: RuntimeStatus = { status: "idle", total: 0, translated: 0, failed: 0, hidden: false };

  function render(status: RuntimeStatus): void {
    root.innerHTML = `
      <span>${label(status)}</span>
      <span style="opacity:.7;margin-left:8px">${status.translated}/${status.total}</span>
      ${
        expanded
          ? `<span style="margin-left:10px">暂停</span><span style="margin-left:8px">隐藏</span><span style="margin-left:8px">清除</span>`
          : ""
      }
    `;
    root.querySelectorAll("span").forEach((span) => {
      if (span.textContent === "暂停") span.addEventListener("click", (event) => { event.stopPropagation(); actions.onPause(); });
      if (span.textContent === "隐藏") span.addEventListener("click", (event) => { event.stopPropagation(); actions.onToggleHidden(); });
      if (span.textContent === "清除") span.addEventListener("click", (event) => { event.stopPropagation(); actions.onClear(); });
    });
  }

  root.addEventListener("click", () => {
    expanded = !expanded;
    root.dataset.expanded = String(expanded);
    render(currentStatus);
  });

  function update(status: RuntimeStatus): void {
    currentStatus = status;
    render(status);
  }

  return {
    update,
    remove() {
      root.remove();
    }
  };
}
```

运行：

```bash
npm run test -- src/content/queue src/content/toolbar
npm run typecheck
```

预期：通过。

- [ ] **提交**

```bash
git add src/content/queue src/content/toolbar
git commit -m "feat: add lazy translation queue"
```

---

## 任务 6：content runtime 集成与消息控制

**文件:**

- 新建: `src/content/runtime.ts`
- 新建: `src/content/index.ts`
- 测试: `src/content/runtime.test.ts`

- [ ] **步骤 1：写 runtime 集成测试**

创建 `src/content/runtime.test.ts`：

```ts
import { describe, expect, it, vi } from "vitest";
import { createContentRuntime } from "./runtime";

describe("createContentRuntime", () => {
  it("starts, scans blocks, and renders translated text", async () => {
    document.body.innerHTML = `<article><p>This is a long readable paragraph with enough words to translate from English into Chinese.</p></article>`;
    vi.spyOn(chrome.runtime, "sendMessage").mockResolvedValue({
      ok: true,
      results: [
        {
          id: expect.any(String),
          sourceText: expect.any(String),
          translatedText: "这是一段中文译文。",
          fromCache: false
        }
      ]
    });

    const runtime = createContentRuntime({ observeViewport: false });
    await runtime.start();

    expect(document.body).toHaveTextContent("这是一段中文译文。");
  });
});
```

- [ ] **步骤 2：实现 runtime**

创建 `src/content/runtime.ts`：

```ts
import { clearTranslations, injectTranslation, markTranslationError, setTranslationsHidden } from "./dom/translationLayer";
import { collectTextBlocks, type TextBlock } from "./dom/textBlocks";
import { TranslationQueue } from "./queue/translationQueue";
import { createToolbar } from "./toolbar/toolbar";
import type { RuntimeStatus, TranslationBatchResult } from "../shared/types";

interface RuntimeOptions {
  observeViewport: boolean;
}

export function createContentRuntime(options: RuntimeOptions = { observeViewport: true }) {
  const blocks = new Map<string, TextBlock>();
  let observer: IntersectionObserver | undefined;
  let hidden = false;
  let status: RuntimeStatus = { status: "idle", total: 0, translated: 0, failed: 0, hidden: false };

  const toolbar = createToolbar({
    onPause: () => queue.pause(),
    onResume: () => queue.resume(),
    onClear: () => clearTranslations(),
    onRetry: () => start(),
    onToggleHidden: () => {
      hidden = !hidden;
      setTranslationsHidden(hidden);
      status = { ...status, hidden };
      toolbar.update(status);
    }
  });

  const queue = new TranslationQueue({
    batchSize: 6,
    concurrency: 1,
    async translate(items) {
      const response = await chrome.runtime.sendMessage({
        type: "ENZYME_TRANSLATE_BATCH",
        payload: { pageUrl: window.location.href, items }
      });
      return response.results as TranslationBatchResult[];
    },
    onResult(result) {
      const block = blocks.get(result.id);
      if (!block) return;
      if (result.translatedText) injectTranslation(block.element, result.translatedText);
      if (result.error) markTranslationError(block.element, result.error);
    },
    onStatus(nextStatus) {
      status = { ...nextStatus, hidden };
      toolbar.update(status);
    }
  });

  function enqueueBlock(block: TextBlock): void {
    blocks.set(block.id, block);
    queue.enqueue({ id: block.id, sourceText: block.text });
  }

  async function start(): Promise<void> {
    const found = collectTextBlocks(document.body);
    for (const block of found) {
      if (!options.observeViewport) enqueueBlock(block);
      else observer?.observe(block.element);
    }
  }

  if (options.observeViewport) {
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const block = Array.from(blocks.values()).find((candidate) => candidate.element === entry.target);
          if (block) enqueueBlock(block);
          observer?.unobserve(entry.target);
        }
      },
      { rootMargin: "600px 0px" }
    );
  }

  return {
    start,
    pause: () => queue.pause(),
    resume: () => queue.resume(),
    clear: () => clearTranslations(),
    status: () => status
  };
}
```

- [ ] **步骤 3：修正 observer 预注册逻辑**

修改 `src/content/runtime.ts` 中 `start()`，确保视口模式下先把 block 放入 `blocks` 再 observe：

```ts
async function start(): Promise<void> {
  const found = collectTextBlocks(document.body);
  for (const block of found) {
    blocks.set(block.id, block);
    if (!options.observeViewport) enqueueBlock(block);
    else observer?.observe(block.element);
  }
}
```

运行：

```bash
npm run test -- src/content/runtime.test.ts
```

预期：通过。

- [ ] **步骤 4：创建 content script 入口**

创建 `src/content/index.ts`：

```ts
import { createContentRuntime } from "./runtime";
import type { ContentRequest } from "../shared/types";

declare global {
  interface Window {
    __enzymeImmersiveTranslatorRuntime?: ReturnType<typeof createContentRuntime>;
  }
}

if (!window.__enzymeImmersiveTranslatorRuntime) {
  window.__enzymeImmersiveTranslatorRuntime = createContentRuntime();
}

chrome.runtime.onMessage.addListener((message: ContentRequest, _sender, sendResponse) => {
  const runtime = window.__enzymeImmersiveTranslatorRuntime;
  if (!runtime) {
    sendResponse({ ok: false, error: "runtime-not-ready" });
    return false;
  }

  if (message.type === "ENZYME_START_TRANSLATION") void runtime.start().then(() => sendResponse({ ok: true }));
  if (message.type === "ENZYME_PAUSE_TRANSLATION") { runtime.pause(); sendResponse({ ok: true }); }
  if (message.type === "ENZYME_RESUME_TRANSLATION") { runtime.resume(); sendResponse({ ok: true }); }
  if (message.type === "ENZYME_CLEAR_TRANSLATIONS") { runtime.clear(); sendResponse({ ok: true }); }
  if (message.type === "ENZYME_GET_STATUS") sendResponse({ ok: true, status: runtime.status() });

  return true;
});
```

- [ ] **步骤 5：运行 content 验证**

运行：

```bash
npm run test -- src/content
npm run typecheck
npm run build
```

预期：测试、类型检查、构建都通过。

- [ ] **提交**

```bash
git add src/content
git commit -m "feat: wire content translation runtime"
```

---

## 任务 7：popup 和 options 用户界面

**文件:**

- 新建: `src/popup/main.tsx`
- 新建: `src/popup/Popup.tsx`
- 新建: `src/popup/Popup.css`
- 新建: `src/options/main.tsx`
- 新建: `src/options/Options.tsx`
- 新建: `src/options/Options.css`
- 测试: `src/popup/Popup.test.tsx`
- 测试: `src/options/Options.test.tsx`

- [ ] **步骤 1：写 popup 测试**

创建 `src/popup/Popup.test.tsx`：

```tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Popup } from "./Popup";

describe("Popup", () => {
  it("starts translation from the popup", async () => {
    const sendMessage = vi.spyOn(chrome.runtime, "sendMessage").mockResolvedValue({ ok: true });
    render(<Popup />);

    await userEvent.click(screen.getByRole("button", { name: "翻译当前页" }));

    expect(sendMessage).toHaveBeenCalledWith({ type: "ENZYME_START_ACTIVE_TAB" });
  });
});
```

- [ ] **步骤 2：实现 popup**

创建 `src/popup/Popup.tsx`：

```tsx
import "./Popup.css";

export function Popup() {
  async function startTranslation() {
    await chrome.runtime.sendMessage({ type: "ENZYME_START_ACTIVE_TAB" });
  }

  async function openOptions() {
    chrome.runtime.openOptionsPage();
  }

  return (
    <main className="popup">
      <header>
        <h1>沉浸式翻译</h1>
        <p>点击后翻译当前网页。</p>
      </header>
      <button className="primary" onClick={startTranslation}>翻译当前页</button>
      <button onClick={openOptions}>打开设置</button>
    </main>
  );
}
```

创建 `src/popup/main.tsx`：

```tsx
import { createRoot } from "react-dom/client";
import { Popup } from "./Popup";

createRoot(document.getElementById("root")!).render(<Popup />);
```

创建 `src/popup/Popup.css`：

```css
body {
  margin: 0;
}

.popup {
  width: 280px;
  padding: 14px;
  color: #111827;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

.popup h1 {
  margin: 0 0 4px;
  font-size: 16px;
}

.popup p {
  margin: 0 0 12px;
  color: #4b5563;
  font-size: 13px;
}

.popup button {
  width: 100%;
  border: 1px solid #d1d5db;
  border-radius: 8px;
  background: white;
  color: #111827;
  padding: 9px 10px;
  margin-top: 8px;
  cursor: pointer;
}

.popup button.primary {
  border-color: #2563eb;
  background: #2563eb;
  color: white;
}
```

运行：

```bash
npm run test -- src/popup/Popup.test.tsx
```

预期：通过。

- [ ] **步骤 3：写 options 测试**

创建 `src/options/Options.test.tsx`：

```tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Options } from "./Options";

describe("Options", () => {
  it("saves provider settings and requests host permission", async () => {
    const permissionSpy = vi.spyOn(chrome.permissions, "request").mockResolvedValue(true);
    render(<Options />);

    await userEvent.type(screen.getByLabelText("baseURL"), "https://api.openai.com/v1");
    await userEvent.type(screen.getByLabelText("model"), "gpt-4.1-mini");
    await userEvent.type(screen.getByLabelText("apiKey"), "sk-test");
    await userEvent.click(screen.getByRole("button", { name: "保存设置" }));

    expect(permissionSpy).toHaveBeenCalledWith({ origins: ["https://api.openai.com/*"] });
    expect(await chrome.storage.local.get("settings")).toEqual({
      settings: { baseURL: "https://api.openai.com/v1", model: "gpt-4.1-mini", apiKey: "sk-test" }
    });
  });
});
```

- [ ] **步骤 4：实现 options**

创建 `src/options/Options.tsx`：

```tsx
import { FormEvent, useEffect, useState } from "react";
import { requestProviderHostPermission } from "../shared/permissions";
import { clearTranslationCache, getTranslatorSettings, saveTranslatorSettings } from "../shared/storage";
import type { TranslatorSettings } from "../shared/types";
import "./Options.css";

const emptySettings: TranslatorSettings = { baseURL: "", model: "", apiKey: "" };

export function Options() {
  const [settings, setSettings] = useState<TranslatorSettings>(emptySettings);
  const [message, setMessage] = useState("");

  useEffect(() => {
    void getTranslatorSettings().then(setSettings);
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    const granted = await requestProviderHostPermission(settings.baseURL);
    if (!granted) {
      setMessage("未授予 provider 访问权限。");
      return;
    }
    await saveTranslatorSettings(settings);
    setMessage("设置已保存。");
  }

  async function clearCache() {
    await clearTranslationCache();
    setMessage("缓存已清除。");
  }

  return (
    <main className="options">
      <h1>沉浸式翻译设置</h1>
      <form onSubmit={save}>
        <label>
          <span>baseURL</span>
          <input aria-label="baseURL" value={settings.baseURL} onChange={(event) => setSettings({ ...settings, baseURL: event.target.value })} />
        </label>
        <label>
          <span>model</span>
          <input aria-label="model" value={settings.model} onChange={(event) => setSettings({ ...settings, model: event.target.value })} />
        </label>
        <label>
          <span>apiKey</span>
          <input aria-label="apiKey" type="password" value={settings.apiKey} onChange={(event) => setSettings({ ...settings, apiKey: event.target.value })} />
        </label>
        <button type="submit">保存设置</button>
      </form>
      <button type="button" onClick={clearCache}>清除缓存</button>
      <p role="status">{message}</p>
    </main>
  );
}
```

创建 `src/options/main.tsx`：

```tsx
import { createRoot } from "react-dom/client";
import { Options } from "./Options";

createRoot(document.getElementById("root")!).render(<Options />);
```

创建 `src/options/Options.css`：

```css
body {
  margin: 0;
  background: #f9fafb;
}

.options {
  max-width: 640px;
  margin: 0 auto;
  padding: 32px 20px;
  color: #111827;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

.options h1 {
  font-size: 22px;
}

.options label {
  display: grid;
  gap: 6px;
  margin: 14px 0;
}

.options input {
  border: 1px solid #d1d5db;
  border-radius: 8px;
  padding: 10px;
  font: inherit;
}

.options button {
  border: 1px solid #2563eb;
  border-radius: 8px;
  background: #2563eb;
  color: white;
  padding: 10px 12px;
  margin-right: 8px;
  cursor: pointer;
}
```

运行：

```bash
npm run test -- src/popup src/options
npm run typecheck
npm run build
```

预期：测试、类型检查、构建都通过。

- [ ] **提交**

```bash
git add src/popup src/options popup.html options.html
git commit -m "feat: add extension popup and options"
```

---

## 任务 8：本地验证文档和端到端冒烟检查

**文件:**

- 新建: `README.md`
- 修改: `docs/superpowers/specs/2026-06-07-immersive-translation-extension-design.md`，仅当实现中出现必须同步的已确认设计细节时修改。

- [ ] **步骤 1：写 README**

创建 `README.md`：

```md
# Enzyme Immersive Translator

Chrome Extension Manifest V3 immersive translation prototype.

## Development

```bash
npm install
npm run test
npm run typecheck
npm run build
```

## Load in Chrome

1. Open `chrome://extensions`.
2. Enable Developer mode.
3. Click Load unpacked.
4. Select the `dist` directory.
5. Open the extension options page and save `baseURL`, `model`, and `apiKey`.
6. Open an English article page.
7. Click the extension action, then click Translate current page.

## v1 Scope

- Manual trigger only.
- English and other foreign-language readable web pages to Simplified Chinese.
- Paragraph-below-source bilingual layout.
- Lazy translation near the viewport.
- Local cache keyed by page URL, source text hash, target language, and model.
- Skips inputs, editable areas, password fields, and code blocks.
```

- [ ] **步骤 2：运行完整自动验证**

运行：

```bash
npm run test
npm run typecheck
npm run build
```

预期：

- `npm run test` 通过。
- `npm run typecheck` 通过。
- `npm run build` 生成可加载的 `dist/`。

- [ ] **步骤 3：手动 Chrome 冒烟验证**

运行：

```bash
open -a "Google Chrome" chrome://extensions
```

预期：

- Chrome 打开扩展管理页。
- 加载 `dist/` 后插件出现在扩展列表。
- options 页面可保存 `baseURL`、`model`、`apiKey`。
- 在普通英文文章页点击 popup 的“翻译当前页”后，页面右下角出现状态胶囊。
- 进入视口附近的英文段落下方出现中文译文。
- 表单输入框、代码块和可编辑区域没有被提交翻译。

- [ ] **步骤 4：提交**

```bash
git add README.md docs/superpowers/specs/2026-06-07-immersive-translation-extension-design.md
git commit -m "docs: add local extension verification"
```

---

## 参考资料

- Chrome `activeTab` 官方说明：`https://developer.chrome.com/docs/extensions/develop/concepts/activeTab`
- Chrome `scripting` API 官方说明：`https://developer.chrome.com/docs/extensions/reference/scripting/`
- Chrome permissions 和 `optional_host_permissions` 官方说明：`https://developer.chrome.com/docs/extensions/reference/api/permissions`

## 自检

- spec 中的手动触发、段落下方译文、视口懒加载、OpenAI-compatible API、本地缓存、段落级错误、隐私跳过范围、popup/options、页面状态胶囊都已映射到任务。
- plan 没有保留占位标记、未命名文件、未定义接口或跨任务省略步骤。
- 共享类型在 Task 2 定义，后续 background、content、popup、options 都使用同一批类型名。
