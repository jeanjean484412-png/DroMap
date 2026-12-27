import type { Language } from "@/lib/dromap/i18n/locale";
import { legalMetadata } from "@/lib/dromap/seo";
import { TermsContent } from "../../conditions-generales/page";

type Props = { params: Promise<{ lang: Language }> };

export async function generateMetadata({ params }: Props) {
  return legalMetadata((await params).lang, "conditions-generales");
}

export default async function Page({ params }: Props) {
  return <TermsContent language={(await params).lang} />;
}
