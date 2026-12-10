import { zhCN } from "./zh-CN";

export type Locale = "en" | "zh-CN";
export type LocalePreference = "system" | Locale;
export type MessageValues = Readonly<Record<string, string | number>>;
export const locales = [
  { id: "en", label: "English", direction: "ltr" },
  { id: "zh-CN", label: "简体中文", direction: "ltr" },
] as const satisfies ReadonlyArray<{ id: Locale; label: string; direction: "ltr" | "rtl" }>;
export const LOCALE_STORAGE_KEY = "agetor.ui.locale.v1";
const catalogs: Record<Locale, Readonly<Record<string, string>>> = {
  // The English source text is also the catalog key. This keeps the default
  // visible when a key has not been translated or a new locale is incomplete.
  en: {},
  "zh-CN": zhCN,
};

export function parseLocalePreference(value: unknown): LocalePreference {
  return locales.find((locale) => locale.id === value)?.id ?? "system";
}

export function detectLocale(languages: readonly string[]): Locale {
  for (const language of languages) {
    const primary = language.trim().toLowerCase().split(/[-_]/)[0];
    if (primary === "zh") return "zh-CN";
    if (primary === "en") return "en";
  }
  return "en";
}

export function translate(locale: Locale, message: string, values?: MessageValues): string {
  const catalog = catalogs[locale];
  const text = Object.hasOwn(catalog, message) ? catalog[message]! : message;
  if (!values) return text;
  return text.replace(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g, (token: string, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : token);
}

function readPreference(): LocalePreference {
  try {
    return parseLocalePreference(globalThis.localStorage?.getItem(LOCALE_STORAGE_KEY));
  } catch {
    return "system";
  }
}

export function resolveLocale(next: LocalePreference, languages: readonly string[]): Locale {
  return next === "system" ? detectLocale(languages) : next;
}

let preference: LocalePreference = readPreference();
const subscribers = new Set<() => void>();

export function getLocalePreference(): LocalePreference {
  return preference;
}
export function getLocale(): Locale {
  const browser = globalThis.navigator;
  return resolveLocale(preference, browser?.languages ?? (browser?.language ? [browser.language] : []));
}
export function subscribeLocale(listener: () => void): () => void {
  subscribers.add(listener);
  return () => { subscribers.delete(listener); };
}
export function syncDocumentLocale(): void {
  const html = globalThis.document?.documentElement;
  if (!html) return;
  const locale = locales.find((entry) => entry.id === getLocale())!;
  html.lang = locale.id;
  html.dir = locale.direction;
}
export function setLocalePreference(next: LocalePreference): void {
  const valid = parseLocalePreference(next);
  if (preference === valid) return;
  preference = valid;
  try {
    globalThis.localStorage?.setItem(LOCALE_STORAGE_KEY, preference);
  } catch {
    // The session still works when the webview blocks persistent storage.
  }
  syncDocumentLocale();
  for (const listener of [...subscribers]) listener();
}
export function onSystemLanguageChange(): void {
  if (preference !== "system") return;
  syncDocumentLocale();
  for (const listener of [...subscribers]) listener();
}
/** English message key in module metadata; render it with uiText/useTranslations. */
export function deferredUiText<const Key extends string>(key: Key): Key {
  return key;
}
export function uiText(message: string, values?: MessageValues): string {
  return translate(getLocale(), message, values);
}
export function uiPlural(count: number, singular: string, plural: string, values: MessageValues = {}): string {
  return pluralText(getLocale(), count, singular, plural, values);
}
export function pluralText(locale: Locale, count: number, singular: string, plural: string, values: MessageValues = {}): string {
  return translate(locale, new Intl.PluralRules(locale).select(count) === "one" ? singular : plural, { ...values, count });
}
