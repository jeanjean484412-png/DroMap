import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { LanguageProvider } from "@/components/dromap-product/language-provider";
import { isLanguage } from "@/lib/dromap/i18n/locale";

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ lang: "fr" }, { lang: "en" }];
}

export default async function LocalizedLayout({ children, params }: {
  children: ReactNode;
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  if (!isLanguage(lang)) notFound();
  return <LanguageProvider language={lang}>{children}</LanguageProvider>;
}
