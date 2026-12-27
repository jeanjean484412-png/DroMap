import type { Language } from "@/lib/dromap/i18n/locale";
import { legalMetadata } from "@/lib/dromap/seo";
import CreditsPage from "../../credits/page";

type Props = { params: Promise<{ lang: Language }> };

export async function generateMetadata({ params }: Props) {
  return legalMetadata((await params).lang, "credits");
}

export default CreditsPage;
