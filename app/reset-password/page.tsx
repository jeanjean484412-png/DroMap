import { DromapResetPasswordClient } from "@/components/dromap-product/reset-password-client";
import { authMetadata } from "@/lib/dromap/seo";
import { LanguageProvider } from "@/components/dromap-product/language-provider";

export const metadata = authMetadata("fr", "reset-password");

export default function ResetPasswordPage() { return <LanguageProvider><DromapResetPasswordClient /></LanguageProvider>; }
