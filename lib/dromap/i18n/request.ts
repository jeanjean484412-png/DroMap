import { cookies, headers } from "next/headers";
import { isLanguage, languageKey, resolveLanguage } from "./locale";

export async function getRequestLanguage() {
  const preference = (await cookies()).get(languageKey)?.value;
  if (isLanguage(preference)) return preference;

  const header = (await headers()).get("accept-language") ?? "";
  const languages = header.split(",")
    .map((item) => {
      const [tag, ...params] = item.trim().split(";");
      const quality = params.find((param) => param.trim().startsWith("q="));
      return { tag, weight: quality ? Number(quality.trim().slice(2)) : 1 };
    })
    .filter(({ weight }) => weight > 0 && weight <= 1)
    .sort((a, b) => b.weight - a.weight)
    .map(({ tag }) => tag);
  return resolveLanguage("auto", languages);
}
