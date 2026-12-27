import type { Language } from "@/lib/dromap/i18n/locale";
import { pricingMetadata } from "@/lib/dromap/seo";
import PricingPage from "../../pricing/page";

export async function generateMetadata({ params }: { params: Promise<{ lang: Language }> }) {
  return pricingMetadata((await params).lang);
}

export default PricingPage;
