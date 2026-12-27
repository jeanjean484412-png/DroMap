import { redirect } from "next/navigation";
import { getRequestLanguage } from "@/lib/dromap/i18n/request";
import { readAuthCookies } from "@/lib/dromap/server/supabase-rest";

export default async function HomePage() {
  const { accessToken, refreshToken } = await readAuthCookies();
  if (accessToken || refreshToken) redirect("/dashboard");
  redirect(`/${await getRequestLanguage()}`);
}
