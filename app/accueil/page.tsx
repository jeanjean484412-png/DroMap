import { redirect } from "next/navigation";
import { getRequestLanguage } from "@/lib/dromap/i18n/request";

export default async function AccueilPage() {
  redirect(`/${await getRequestLanguage()}`);
}
