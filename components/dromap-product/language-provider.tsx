"use client";

import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { getLocalization, isLanguage, languageKey, resolveLanguage, type Language, type LanguagePreference } from "@/lib/dromap/i18n/locale";

const localizations = { fr: getLocalization("fr"), en: getLocalization("en") };

type LanguageContextValue = ReturnType<typeof getLocalization> & {
  preference: LanguagePreference;
  setPreference: (value: LanguagePreference) => void;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);
const fallback: LanguageContextValue = {
  ...localizations.fr,
  preference: "auto",
  setPreference: () => {},
};

export function useLanguage() {
  return useContext(LanguageContext) ?? fallback;
}

export function LanguageProvider({ children, language }: { children: ReactNode; language?: Language }) {
  const parent = useContext(LanguageContext);
  if (parent) {
    if (!language) return children;
    return (
      <LanguageContext.Provider value={{ ...parent, ...localizations[language] }}>
        {children}
      </LanguageContext.Provider>
    );
  }
  return <LanguageSettings fixedLanguage={language}>{children}</LanguageSettings>;
}

function LanguageSettings({ children, fixedLanguage }: { children: ReactNode; fixedLanguage?: Language }) {
  const pathname = usePathname();
  const [preference, setPreference] = useState<LanguagePreference>("auto");
  const [languages, setLanguages] = useState<readonly string[]>([]);

  useEffect(() => {
    if (fixedLanguage) return;
    function updateLanguages() {
      setLanguages(navigator.languages ?? [navigator.language]);
    }
    updateLanguages();
    try {
      const stored = localStorage.getItem(languageKey);
      if (isLanguage(stored)) setPreference(stored);
    } catch {
      // La langue reste modifiable en mémoire si le stockage est bloqué.
    }
    window.addEventListener("languagechange", updateLanguages);
    return () => window.removeEventListener("languagechange", updateLanguages);
  }, [fixedLanguage]);

  function changePreference(value: LanguagePreference) {
    setPreference(value);
    const maxAge = value === "auto" ? 0 : 31536000;
    document.cookie = `${languageKey}=${value}; Path=/; Max-Age=${maxAge}; SameSite=Lax`;
    try {
      if (value === "auto") localStorage.removeItem(languageKey);
      else localStorage.setItem(languageKey, value);
    } catch {
      // Le choix reste actif pour la session courante.
    }
  }

  const language = fixedLanguage ?? resolveLanguage(preference, languages);
  useEffect(() => {
    const routeLanguage = pathname?.split("/")[1];
    document.documentElement.lang = isLanguage(routeLanguage) ? routeLanguage : language;
  }, [language, pathname]);
  return (
    <LanguageContext.Provider value={{ ...localizations[language], preference, setPreference: changePreference }}>
      {children}
    </LanguageContext.Provider>
  );
}
