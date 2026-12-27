import { DromapHelpClient } from "@/components/dromap-product/help-client";
import { helpMetadata } from "@/lib/dromap/seo";

export const metadata = helpMetadata("fr");

export default function HelpPage() {
  return <DromapHelpClient />;
}
