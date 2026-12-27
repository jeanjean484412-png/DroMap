import { DromapResendConfirmationClient } from "@/components/dromap-product/resend-confirmation-client";
import { authMetadata } from "@/lib/dromap/seo";
import { LanguageProvider } from "@/components/dromap-product/language-provider";

export const metadata = authMetadata("fr", "resend-confirmation");

export default function ResendConfirmationPage() {
  return <LanguageProvider><DromapResendConfirmationClient /></LanguageProvider>;
}
