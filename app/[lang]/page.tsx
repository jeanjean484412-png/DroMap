import { DromapHomePage } from "@/components/dromap-product/home-page";
import type { Language } from "@/lib/dromap/i18n/locale";
import { homeMetadata } from "@/lib/dromap/seo";

type Props = { params: Promise<{ lang: Language }> };

export async function generateMetadata({ params }: Props) {
  return homeMetadata((await params).lang);
}

export default async function LocalizedHome({ params }: Props) {
  return <DromapHomePage language={(await params).lang} />;
}
