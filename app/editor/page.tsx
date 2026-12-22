"use client";

import { useState } from "react";
import { EditorLoadingOverlay } from "@/components/dromap-product/editor-loading-overlay";
import { EditorSurface } from "@/editor/editor-surface";

export default function StandaloneEditorPage() {
  const [mapReady, setMapReady] = useState(false);

  return (
    <>
      <main className="h-screen w-full overflow-hidden" aria-busy={!mapReady}>
        <EditorSurface onMapPresentationReady={() => setMapReady(true)} />
      </main>
      {!mapReady ? <EditorLoadingOverlay /> : null}
    </>
  );
}
