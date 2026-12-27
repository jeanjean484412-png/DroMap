import type { Language } from "@/lib/dromap/i18n/locale";
import { legalMetadata } from "@/lib/dromap/seo";
import { PrivacyContent } from "../../confidentialite/page";

type Props = { params: Promise<{ lang: Language }> };

export async function generateMetadata({ params }: Props) {
  return legalMetadata((await params).lang, "confidentialite");
}

export default async function Page({ params }: Props) {
  return <PrivacyContent language={(await params).lang} />;
}
