import type { Language } from "@/lib/dromap/i18n/locale";
import { helpMetadata } from "@/lib/dromap/seo";
import Page from "../../help/page";

export async function generateMetadata({ params }: { params: Promise<{ lang: Language }> }) {
  return helpMetadata((await params).lang);
}

export default Page;
