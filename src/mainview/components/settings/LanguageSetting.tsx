import { Select } from "@/components/ui/select";
import { locales, parseLocalePreference, setLocalePreference } from "@/lib/i18n/locale";
import { useLocalePreference, useTranslations } from "@/lib/i18n/react";

export function LanguageSetting() {
  const preference = useLocalePreference();
  const t = useTranslations();
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <label className="text-sm font-medium" htmlFor="ui-language">{t("Interface language")}</label>
        <p className="text-xs text-muted-foreground">{t("Changes the app interface, not agent responses.")}</p>
      </div>
      <Select
        id="ui-language"
        className="w-40"
        value={preference}
        onChange={(event) => setLocalePreference(parseLocalePreference(event.target.value))}
      >
        <option value="system">{t("System language")}</option>
        {locales.map((locale) => <option key={locale.id} value={locale.id}>{locale.label}</option>)}
      </Select>
    </div>
  );
}
