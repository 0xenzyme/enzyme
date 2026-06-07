import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cacheStorageKey } from "../shared/storage";
import { Options } from "./Options";

interface PromiseMock {
  mockResolvedValue(value: unknown): PromiseMock;
}

function asPromiseMock(spy: unknown): PromiseMock {
  return spy as PromiseMock;
}

async function waitForSettingsForm(): Promise<HTMLElement> {
  const baseURLInput = screen.getByLabelText("baseURL");
  await waitFor(() => {
    expect(baseURLInput).toBeEnabled();
  });
  return baseURLInput;
}

describe("Options", () => {
  beforeEach(async () => {
    await chrome.storage.local.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("saves provider settings and requests host permission", async () => {
    const permissionSpy = vi.spyOn(chrome.permissions, "request");
    asPromiseMock(permissionSpy).mockResolvedValue(true);
    render(<Options />);

    await userEvent.type(await waitForSettingsForm(), "https://api.openai.com/v1");
    await userEvent.type(screen.getByLabelText("model"), "gpt-4.1-mini");
    await userEvent.type(screen.getByLabelText("apiKey"), "sk-test");
    await userEvent.click(screen.getByRole("button", { name: "保存设置" }));

    await waitFor(() => {
      expect(permissionSpy).toHaveBeenCalledWith({ origins: ["https://api.openai.com/*"] });
    });
    expect(await chrome.storage.local.get("settings")).toEqual({
      settings: { baseURL: "https://api.openai.com/v1", model: "gpt-4.1-mini", apiKey: "sk-test" }
    });
    expect(screen.getByRole("status")).toHaveTextContent("设置已保存。");
  });

  it("does not save when provider host permission is denied", async () => {
    asPromiseMock(vi.spyOn(chrome.permissions, "request")).mockResolvedValue(false);
    render(<Options />);

    await userEvent.type(await waitForSettingsForm(), "https://api.openai.com/v1");
    await userEvent.type(screen.getByLabelText("model"), "gpt-4.1-mini");
    await userEvent.type(screen.getByLabelText("apiKey"), "sk-test");
    await userEvent.click(screen.getByRole("button", { name: "保存设置" }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent("未授予 provider 访问权限。");
    });
    expect(await chrome.storage.local.get("settings")).toEqual({ settings: undefined });
  });

  it("clears the translation cache", async () => {
    await chrome.storage.local.set({
      [cacheStorageKey("a")]: "one",
      settings: { baseURL: "https://api.openai.com/v1", model: "gpt-4.1-mini", apiKey: "sk-test" }
    });

    render(<Options />);
    await waitForSettingsForm();
    await userEvent.click(screen.getByRole("button", { name: "清除缓存" }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent("缓存已清除。");
    });
    expect(await chrome.storage.local.get(null)).toEqual({
      settings: { baseURL: "https://api.openai.com/v1", model: "gpt-4.1-mini", apiKey: "sk-test" }
    });
  });
});
