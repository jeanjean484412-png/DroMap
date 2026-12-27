"use client";

import { useLanguage } from "@/components/dromap-product/language-provider";
import { useEffect, useState } from "react";
import type { DromapMapInset } from "@/lib/dromap/map-insets";

export function InsetArtwork({ inset, width, height }: { inset: DromapMapInset; width: number; height: number }) {
  const { t } = useLanguage();
  const { id, map } = inset;
  const [preview, setPreview] = useState<{ map: typeof map; url: string } | null>(null);
  const [failure, setFailure] = useState<{ map: typeof map; width: number; height: number } | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    let timer: number;
    async function render(attempt: number) {
      try {
        const { createInsetPreview } = await import("./export-download");
        if (!active) return;
        const url = await createInsetPreview({ id, map, title: "", x: 0, y: 0, width: 1 }, { width, height });
        if (active) {
          setFailure(null);
          setPreview({ map, url });
        }
      } catch (error) {
        if (!active) return;
        if (attempt === 0) {
          timer = window.setTimeout(() => void render(1), 650);
        } else {
          console.warn("Impossible de rendre le fond de l’encart.", error);
          setFailure({ map, width, height });
        }
      }
    }
    timer = window.setTimeout(() => void render(0), 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [id, map, width, height, retry]);

  const url = preview?.map === map ? preview.url : "";
  const failed = failure?.map === map && failure.width === width && failure.height === height;
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center">
      {url ? (
        // Image produite directement par le moteur de rendu des exports.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" draggable={false} className="h-full w-full"
          onError={() => { setPreview(null); setFailure({ map, width, height }); }} />
      ) : !failed && (
        <span className="text-xs text-slate-700" role="status">{t("Chargement…")}</span>
      )}
      {failed && (
        <button type="button" className="pointer-events-auto absolute rounded bg-white px-2 py-1 text-xs text-slate-800 shadow"
          onClick={() => { setFailure(null); setRetry((value) => value + 1); }}>
          {t("Recharger l’encart")}
        </button>
      )}
    </div>
  );
}
