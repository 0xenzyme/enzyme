import "@testing-library/jest-dom/vitest";

const storageData = new Map<string, unknown>();

const chromeMock = {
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
};

Object.defineProperty(globalThis, "chrome", {
  configurable: true,
  value: chromeMock as unknown as typeof chrome
});
