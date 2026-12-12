"use client";

import { useEffect, useState } from "react";
import type { DromapMapInset } from "@/lib/dromap/map-insets";

export function InsetArtwork({ inset, width, height }: { inset: DromapMapInset; width: number; height: number }) {
  const { id, map } = inset;
  const [preview, setPreview] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const { createInsetPreview } = await import("./export-download");
        if (!active) return;
        const url = await createInsetPreview({ id, map, title: "", x: 0, y: 0, width: 1 }, { width, height });
        if (active) {
          setFailed(false);
          setPreview(url);
        }
      } catch (error) {
        if (active) {
          console.warn("Impossible de rendre le fond de l’encart.", error);
          setFailed(true);
        }
      }
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [id, map, width, height]);

  return failed || !preview ? (
    <span className="grid h-full place-items-center text-xs text-slate-700" role="status">
      {failed ? "Aperçu indisponible" : "Chargement…"}
    </span>
  ) : (
    // Image produite directement par le moteur de rendu des exports.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={preview} alt="" draggable={false} className="pointer-events-none h-full w-full" />
  );
}
