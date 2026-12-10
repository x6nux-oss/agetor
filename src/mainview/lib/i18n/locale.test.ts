import { afterEach, describe, expect, test } from "bun:test";
import { detectLocale, getLocalePreference, parseLocalePreference, resolveLocale, setLocalePreference, subscribeLocale, translate } from "./locale";
import { zhCN } from "./zh-CN";

afterEach(() => setLocalePreference("system"));

describe("UI localization", () => {
  test("honors preferred system languages and falls back to English", () => {
    expect(detectLocale(["fr-FR", "zh-Hans", "en-US"])).toBe("zh-CN");
    expect(detectLocale(["EN-gb", "zh_CN"])).toBe("en");
    expect(detectLocale(["de-DE"])).toBe("en");
    expect(resolveLocale("en", ["zh-CN"])).toBe("en");
    expect(parseLocalePreference("unknown")).toBe("system");
    expect(parseLocalePreference("zh-CN")).toBe("zh-CN");
  });

  test("falls back per message and never accesses an inherited key", () => {
    expect(translate("zh-CN", "Settings")).toBe("设置");
    expect(translate("en", "Settings")).toBe("Settings");
    expect(translate("zh-CN", "A new untranslated message.")).toBe("A new untranslated message.");
    expect(translate("zh-CN", "constructor")).toBe("constructor");
  });

  test("interpolates raw user values without translating or reprocessing them", () => {
    expect(translate("en", "Task {task}", { task: "Settings" })).toBe("Task Settings");
    expect(translate("zh-CN", "Task {task}", { task: "{other}", other: "another" })).toBe("任务 {other}");
    expect(translate("en", "Task {task}", {})).toBe("Task {task}");
  });

  test("a locale update notifies existing subscribers without remounting", () => {
    const seen: string[] = [];
    const stop = subscribeLocale(() => seen.push(getLocalePreference()));
    setLocalePreference("en");
    setLocalePreference("zh-CN");
    setLocalePreference("zh-CN");
    stop();
    setLocalePreference("en");
    expect(seen).toEqual(["en", "zh-CN"]);
  });

  test("Chinese catalog preserves English placeholders", () => {
    function tokens(s: string): string[] { return [...s.matchAll(/\{([A-Za-z][A-Za-z0-9_]*)\}/g)].map((m) => m[1]!).sort(); }
    for (const [en, zh] of Object.entries(zhCN)) {
      expect(zh.length).toBeGreaterThan(0);
      expect(tokens(zh)).toEqual(tokens(en));
    }
  });
});
