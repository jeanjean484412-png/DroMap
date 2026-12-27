import { uiEn } from "./ui-en";
import { authEn } from "./auth-en";
import { authFr } from "./auth-fr";
import { en } from "./en";
import { fr } from "./fr";
import { publicEn } from "./public-en";
import { publicFr } from "./public-fr";

export type Language = "fr" | "en";
export const languageKey = "dromap-interface-language";

export function isLanguage(value: unknown): value is Language {
  return value === "fr" || value === "en";
}

export type LanguagePreference = Language | "auto";

export function resolveLanguage(preference: LanguagePreference, languages: readonly string[]): Language {
  if (preference !== "auto") return preference;
  for (const tag of languages) {
    const language = tag.split("-")[0].toLowerCase();
    if (language === "en" || language === "fr") return language;
  }
  return "fr";
}

export function getPublicMessages(language: Language) {
  return language === "en" ? publicEn : publicFr;
}

export function getLocalization(language: Language) {
  const locale = language === "en" ? "en-US" : "fr-FR";
  const messages = { ...(language === "en" ? en : fr), ...getPublicMessages(language), auth: language === "en" ? authEn : authFr };

  function formatDate(value: string | null, options: Intl.DateTimeFormatOptions = {
    dateStyle: "medium",
    timeStyle: "short",
  }) {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString(locale, options);
  }

  function formatEuro(value: number) {
    return value.toLocaleString(locale, {
      style: "currency",
      currency: "EUR",
      minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    });
  }

  function formatBytes(bytes: number, precision?: number) {
    const units = messages.units;
    let value = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
      value /= 1024;
      unit++;
    }
    const digits = precision ?? (value >= 10 ? 1 : 2);
    const number = value.toLocaleString(locale, {
      minimumFractionDigits: unit ? precision : 0,
      maximumFractionDigits: digits,
    });
    return `${number} ${units[unit]}`;
  }

  function t(source: string, ...values: unknown[]) {
    const translated = language === "en" && Object.hasOwn(uiEn, source) ? uiEn[source] : source;
    return values.length ? translated.replace(/\{(\d+)\}/g, (_, index) => String(values[Number(index)])) : translated;
  }

  function displayProjectName(name: string) {
    return name === "Projet sans titre" ? t("Projet sans titre") : name;
  }

  return { language, locale, messages, formatDate, formatEuro, formatBytes, displayProjectName, t };
}
