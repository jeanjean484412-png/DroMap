"use client";

import { useLanguage } from "@/components/dromap-product/language-provider";
import { useId, useMemo, useRef, useState } from "react";
import { getLibraryMarkerColor, NATO_AFFILIATIONS } from "@/lib/dromap/nato-marker-style";
import { getMarkerSymbolHtml, markerSymbolSupportsFill } from "./marker-symbol";
import { MARKER_LIBRARY_PAGE_SIZE } from "./marker-symbol-data";
import { useMarkerSymbolCatalog } from "./use-marker-symbol-catalog";

function normalizeSearch(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
}

export function NatoCataloguePicker({
  onSelect,
  selectedId,
}: {
  onSelect: (id: string) => void;
  selectedId?: string;
}) {
  const { t } = useLanguage();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [family, setFamily] = useState("");
  const [affiliation, setAffiliation] = useState("");
  const [visibleCount, setVisibleCount] = useState(MARKER_LIBRARY_PAGE_SIZE);
  const catalog = useMarkerSymbolCatalog(open);
  const symbols = catalog?.NATO_CATALOGUE_SYMBOLS;
  const families = useMemo(
    () => [...new Set(symbols?.map((symbol) => symbol.family))].sort((a, b) => a.localeCompare(b, "fr")),
    [symbols],
  );
  const filtered = useMemo(() => {
    if (!open || !symbols) return [];
    const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
    return symbols.filter((symbol) => {
      if (family && symbol.family !== family) return false;
      if (affiliation && symbol.affiliation !== affiliation) return false;
      if (!words.length) return true;
      const text = normalizeSearch(`${t(symbol.label)} ${symbol.label} ${t(symbol.family)} ${symbol.keywords.join(" ")}`);
      return words.every((word) => text.includes(word));
    });
  }, [affiliation, family, open, query, symbols, t]);
  const grouped = new Map<string, typeof filtered>();
  for (const symbol of filtered.slice(0, visibleCount)) {
    const options = grouped.get(symbol.family);
    if (options) options.push(symbol);
    else grouped.set(symbol.family, [symbol]);
  }

  function close() {
    dialogRef.current?.close();
    setOpen(false);
  }

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        className="w-full rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-sm font-semibold text-teal-900 hover:bg-teal-100"
        onClick={(event) => {
          event.stopPropagation();
          setQuery("");
          setFamily("");
          setAffiliation(symbols?.find(({ id }) => id === selectedId)?.affiliation ?? "");
          setVisibleCount(MARKER_LIBRARY_PAGE_SIZE);
          dialogRef.current?.showModal();
          setOpen(true);
        }}
      >
        {t("Ouvrir le catalogue OTAN")}
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        className="dromap-window m-auto max-h-[85dvh] w-[min(94vw,60rem)] max-w-none overflow-hidden border border-slate-200 bg-white p-0 text-slate-900 backdrop:bg-slate-950/45"
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
      >
        {open && (
          <div className="dromap-dialog-with-scroll flex flex-col max-h-[85dvh] min-w-0 overscroll-contain">
            <header className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <h2 id={titleId} className="text-base font-bold">{t("Catalogue OTAN")}</h2>
              <button type="button" onClick={close} className="rounded-md border border-slate-200 px-3 py-1.5 text-sm">
                {t("Fermer")}
              </button>
            </header>
            <div className="grid gap-3 border-b border-slate-200 px-4 py-3 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)]">
              <label className="grid min-w-0 gap-1 text-xs font-semibold">
                {t("Rechercher un symbole OTAN")}
                <input
                  autoFocus
                  type="search"
                  placeholder={t("Nom ou code SIDC")}
                  value={query}
                  onChange={(event) => {
                    setQuery(event.currentTarget.value);
                    setVisibleCount(MARKER_LIBRARY_PAGE_SIZE);
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="grid min-w-0 gap-1 text-xs font-semibold">
                {t("Catégorie")}
                <select
                  value={family}
                  onChange={(event) => {
                    setFamily(event.currentTarget.value);
                    setVisibleCount(MARKER_LIBRARY_PAGE_SIZE);
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal"
                >
                  <option value="">{t("Toutes les catégories")}</option>
                  {families.map((name) => <option key={name} value={name}>{t(name)}</option>)}
                </select>
              </label>
              <label className="grid min-w-0 gap-1 text-xs font-semibold">
                {t("Affiliation OTAN")}
                <select
                  value={affiliation}
                  onChange={(event) => {
                    setAffiliation(event.currentTarget.value);
                    setVisibleCount(MARKER_LIBRARY_PAGE_SIZE);
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal"
                >
                  <option value="">{t("Toutes les affiliations")}</option>
                  {NATO_AFFILIATIONS.map(({ code, label }) => (
                    <option key={code} value={code}>{t(label)}</option>
                  ))}
                </select>
              </label>
            </div>
            <div key={JSON.stringify([query, family, affiliation])} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-3">
              <p role="status" className="text-xs text-slate-600">
                {!symbols ? t("Chargement des symboles…") : !filtered.length ? t("Aucun symbole correspondant.") : t("{0} symbole{1}", filtered.length, filtered.length === 1 ? "" : "s")}
              </p>
              {[...grouped].map(([name, options]) => (
                <section key={name} className="space-y-2">
                  <h3 className="text-sm font-bold">{t(name)}</h3>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                    {options.map((symbol) => (
                      <button
                        key={symbol.id}
                        type="button"
                        aria-pressed={symbol.id === selectedId}
                        title={`${t(symbol.label)} · ${symbol.sourceIcon}`}
                        onClick={() => {
                          close();
                          onSelect(symbol.id);
                        }}
                        className="flex min-h-20 flex-col items-center justify-center gap-2 rounded-lg border border-slate-200 p-2 text-center text-xs hover:border-teal-400 hover:bg-teal-50 aria-pressed:border-teal-600 aria-pressed:bg-teal-50"
                      >
                        <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: getMarkerSymbolHtml({
                          properties: {
                            symbol: { type: "builtin", id: symbol.id },
                            style: { color: getLibraryMarkerColor(symbol.id), markerFilled: markerSymbolSupportsFill(symbol.id) },
                          },
                        }, { size: 32, legendArtwork: true }) }} />
                        <span className="line-clamp-2">{t(symbol.label)}</span>
                        {!affiliation && symbol.affiliation && (
                          <span className="text-slate-600">
                            {t(NATO_AFFILIATIONS.find(({ code }) => code === symbol.affiliation)?.label ?? "")}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </section>
              ))}
              {visibleCount < filtered.length && (
                <button type="button" onClick={() => setVisibleCount((count) => count + MARKER_LIBRARY_PAGE_SIZE)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold hover:bg-slate-50">
                  {t("Afficher plus de symboles (")}{visibleCount}/{filtered.length})
                </button>
              )}
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
