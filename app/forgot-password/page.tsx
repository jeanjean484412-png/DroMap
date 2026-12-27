import { DromapForgotPasswordClient } from "@/components/dromap-product/forgot-password-client";
import { authMetadata } from "@/lib/dromap/seo";
import { LanguageProvider } from "@/components/dromap-product/language-provider";

export const metadata = authMetadata("fr", "forgot-password");

export default function ForgotPasswordPage() { return <LanguageProvider><DromapForgotPasswordClient /></LanguageProvider>; }
