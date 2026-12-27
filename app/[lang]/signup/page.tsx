import type { Language } from "@/lib/dromap/i18n/locale";
import { signupMetadata } from "@/lib/dromap/seo";
import SignupPage from "../../signup/page";

export async function generateMetadata({ params }: { params: Promise<{ lang: Language }> }) {
  return signupMetadata((await params).lang);
}

export default SignupPage;
