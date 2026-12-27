"use client";

import { useLanguage } from "./language-provider";
import { DromapLegalContactLink } from "./legal-contact-link";

export function BetaBanner() {
  const { language, messages: { beta } } = useLanguage();
  return (
    <aside lang={language} className="rounded-xl border border-teal-200 bg-teal-50 p-4 text-sm text-teal-950">
      <p className="font-bold">{beta.notice}</p>
      <p className="mt-2">{beta.details}</p>
      <DromapLegalContactLink className="mt-3 font-bold underline">{beta.feedback}</DromapLegalContactLink>
    </aside>
  );
}
