import type { Language } from "@/lib/dromap/i18n/locale";
import { DROMAP_PRIVATE_ROBOTS } from "@/lib/dromap/seo";
import StandaloneEditorPage from "../../editor/page";

export async function generateMetadata({ params }: { params: Promise<{ lang: Language }> }) {
  const { lang } = await params;
  return {
    title: lang === "en" ? "Map editor" : "Éditeur cartographique",
    robots: DROMAP_PRIVATE_ROBOTS,
  };
}

export default StandaloneEditorPage;
