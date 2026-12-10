import { useSyncExternalStore } from "react";
import { getLocale, getLocalePreference, subscribeLocale, uiText, type Locale, type LocalePreference } from "./locale";

export function useLocale(): Locale {
  return useSyncExternalStore<Locale>(subscribeLocale, getLocale, () => "en");
}

/** Subscribe the component to locale changes without remounting its state. */
export function useTranslations(): typeof uiText {
  useLocale();
  return uiText;
}

export function useLocalePreference(): LocalePreference {
  return useSyncExternalStore<LocalePreference>(subscribeLocale, getLocalePreference, () => "system");
}
