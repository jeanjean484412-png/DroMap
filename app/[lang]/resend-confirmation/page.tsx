import type { Language } from "@/lib/dromap/i18n/locale";
import { authMetadata } from "@/lib/dromap/seo";
import Page from "../../resend-confirmation/page";

export async function generateMetadata({ params }: { params: Promise<{ lang: Language }> }) {
  return authMetadata((await params).lang, "resend-confirmation");
}

export default Page;
