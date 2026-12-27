import { useLanguage } from "@/components/dromap-product/language-provider";
import type { ButtonHTMLAttributes } from "react";
import motionStyles from "./tool-button-motion.module.css";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>;

export function BuildingsButton({ locked, label = "Bâtiments", sources = "IGN en France, Overture Maps ailleurs.", ...props }: ButtonProps & {
  locked?: boolean;
  label?: string;
  sources?: string;
}) {
  const { t } = useLanguage();
  return (
    <button type="button" {...props}
      className={`${motionStyles.libraryChoice} flex w-full items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-3 text-left font-bold text-amber-950`}
      title={props.title ?? (locked ? t("Importer des bâtiments — accès premium") : t("Importer les bâtiments de la zone"))}>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-amber-800 shadow-sm">
        <span className={motionStyles.libraryIcon}>
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor"
            strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 21V8l8-5 8 5v13" />
            <path d="M9 21v-6h6v6" />
            <path d="M8 10h.01M12 10h.01M16 10h.01" />
          </svg>
        </span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block">{t(label)}{locked ? " 🔒" : ""}</span>
        <span className="mt-0.5 block text-[10px] font-medium leading-snug text-amber-800/80">
          {t(sources)}
        </span>
      </span>
    </button>
  );
}

export function RenderButton(props: ButtonProps) {
  const { t } = useLanguage();
  return (
    <button type="button" {...props}
      className="h-9 shrink-0 rounded-xl bg-teal-600 px-3 text-xs font-black text-white shadow-sm transition hover:bg-teal-500 sm:px-4 sm:text-sm">
      {props.children ?? t("Légende & Rendu final")}
    </button>
  );
}
