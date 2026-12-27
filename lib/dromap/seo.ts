import type { Metadata } from "next";
import type { Language } from "./i18n/locale";

export const DROMAP_CANONICAL_ORIGIN = "https://dromap.fr";
export const DROMAP_HOME_TITLE =
  "Créer une carte personnalisée en ligne — DroMap";
export const DROMAP_HOME_DESCRIPTION =
  "Créez une carte géographique personnalisée avec DroMap : marqueurs, zones, légende et import GeoJSON. Essayez l’éditeur cartographique en ligne sans inscription.";
export const DROMAP_SOCIAL_IMAGE = "/dromap-share.png?v=20260915-3";
export const DROMAP_SOCIAL_IMAGE_ALT =
  "DroMap — Créer et personnaliser des cartes en ligne";

export const DROMAP_PRIVATE_ROBOTS: NonNullable<Metadata["robots"]> = {
  index: false,
  follow: false,
  googleBot: {
    index: false,
    follow: false,
    noimageindex: true,
  },
};

export function getDromapCanonicalUrl(path = "/") {
  if (path === "/" || !path) return DROMAP_CANONICAL_ORIGIN;
  return `${DROMAP_CANONICAL_ORIGIN}${path.startsWith("/") ? path : `/${path}`}`;
}

type PublicPageMetadataOptions = {
  title: string;
  description: string;
  path: string;
  absoluteTitle?: boolean;
  language?: Language;
  translations?: string;
};

export function createDromapPublicMetadata({
  title,
  description,
  path,
  absoluteTitle = false,
  language = "fr",
  translations,
}: PublicPageMetadataOptions): Metadata {
  const canonical = getDromapCanonicalUrl(path);
  const socialTitle = absoluteTitle ? title : `${title} — DroMap`;

  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    alternates: {
      canonical,
      languages: translations === undefined ? undefined : languageLinks(translations),
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-image-preview": "large",
        "max-snippet": -1,
        "max-video-preview": -1,
      },
    },
    openGraph: {
      type: "website",
      locale: language === "en" ? "en_US" : "fr_FR",
      siteName: "DroMap",
      url: canonical,
      title: socialTitle,
      description,
      images: [
        {
          url: DROMAP_SOCIAL_IMAGE,
          width: 1200,
          height: 630,
          alt: language === "en" ? "DroMap — Create and customize maps online" : DROMAP_SOCIAL_IMAGE_ALT,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: socialTitle,
      description,
      images: [DROMAP_SOCIAL_IMAGE],
    },
  };
}

function languageLinks(path: string) {
  return {
    fr: getDromapCanonicalUrl(`/fr${path}`),
    en: getDromapCanonicalUrl(`/en${path}`),
    "x-default": getDromapCanonicalUrl(path),
  };
}

export function homeMetadata(language: Language) {
  return createDromapPublicMetadata({
    title: language === "en" ? "Create a custom map online — DroMap" : DROMAP_HOME_TITLE,
    description: language === "en"
      ? "Create a custom map with DroMap. Add markers, draw areas, edit the legend and import GeoJSON. Try the online map editor without signing up."
      : DROMAP_HOME_DESCRIPTION,
    path: `/${language}`,
    absoluteTitle: true,
    language,
    translations: "",
  });
}

export function pricingMetadata(language: Language) {
  return createDromapPublicMetadata({
    title: language === "en" ? "Plans" : "Formules",
    description: language === "en"
      ? "Compare DroMap’s free plan, Plus and Pro subscriptions and the one-time Export Max purchase."
      : "Comparez l’accès gratuit, les abonnements Plus et Pro et l’achat ponctuel Export Max de DroMap.",
    path: `/${language}/pricing`,
    language,
    translations: "/pricing",
  });
}

export function signupMetadata(language: Language): Metadata {
  return {
    title: language === "en" ? "Create an account" : "Créer un compte",
    description: language === "en"
      ? "Create a DroMap account to save your projects online and access them on multiple devices."
      : "Créez un compte DroMap pour enregistrer vos projets en ligne et les retrouver sur plusieurs appareils.",
    robots: DROMAP_PRIVATE_ROBOTS,
    alternates: {
      canonical: getDromapCanonicalUrl(`/${language}/signup`),
      languages: languageLinks("/signup"),
    },
  };
}

const authPages = {
  login: { fr: "Connexion", en: "Sign in" },
  "forgot-password": { fr: "Mot de passe oublié", en: "Forgot your password?" },
  "reset-password": { fr: "Nouveau mot de passe", en: "New password" },
  "resend-confirmation": { fr: "Renvoyer la confirmation d’e-mail", en: "Resend confirmation email" },
};

export function authMetadata(language: Language, page: keyof typeof authPages): Metadata {
  return {
    title: authPages[page][language],
    robots: DROMAP_PRIVATE_ROBOTS,
    alternates: {
      canonical: getDromapCanonicalUrl(`/${language}/${page}`),
      languages: languageLinks(`/${page}`),
    },
  };
}

export function helpMetadata(language: Language) {
  return createDromapPublicMetadata({
    title: language === "en" ? "Help with creating maps online" : "Aide pour créer une carte en ligne",
    description: language === "en"
      ? "DroMap guides for creating maps, adding markers and legends, importing GeoJSON and exporting maps for presentations."
      : "Guides DroMap pour créer une carte avec légende et marqueurs, importer du GeoJSON et exporter une carte.",
    path: `/${language}/help`,
    language,
    translations: "/help",
  });
}

export function legalMetadata(language: Language, page: "conditions-generales" | "confidentialite" | "credits") {
  const titles = {
    "conditions-generales": { fr: "Conditions générales d’utilisation et de vente", en: "Terms of use and sale" },
    confidentialite: { fr: "Politique de confidentialité", en: "Privacy policy" },
    credits: { fr: "Crédits et licences", en: "Credits and licenses" },
  };
  return createDromapPublicMetadata({
    title: titles[page][language],
    description: titles[page][language] + " — DroMap",
    path: `/${language}/${page}`,
    language,
    translations: `/${page}`,
  });
}

export function getDromapSiteVerification(): Metadata["verification"] {
  const google = process.env.GOOGLE_SITE_VERIFICATION?.trim();
  const bing = process.env.BING_SITE_VERIFICATION?.trim();

  if (!google && !bing) return undefined;

  return {
    ...(google ? { google } : {}),
    ...(bing ? { other: { "msvalidate.01": bing } } : {}),
  };
}
