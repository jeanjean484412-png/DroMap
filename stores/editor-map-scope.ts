import { create } from "zustand";
import type { DromapEditorProjectSnapshot } from "@/lib/dromap/editor-project-persistence";

type MapScope = {
  activeId: string | null;
  primary: DromapEditorProjectSnapshot | null;
};

export const useEditorMapScopeStore = create<MapScope>(() => ({
  activeId: null,
  primary: null,
}));
