"use client";

import dynamic from "next/dynamic";
import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent } from "react";
import { createPortal } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";

import { DromapProductBootstrap } from "./product-bootstrap";
import { DromapProductShell } from "./product-shell";
import { DromapButton } from "@/components/dromap-ui/button";
import { DromapDialog } from "@/components/dromap-ui/dialog";
import { DromapEmptyState } from "@/components/dromap-ui/empty-state";
import { DromapStatusBadge } from "@/components/dromap-ui/status-badge";
import {
  getProjectStatusLabel,
  type DromapProject,
} from "@/lib/dromap/product";
import {
  createDromapEditorSnapshotFromImportedProject,
  type DromapEditorProjectSnapshot,
} from "@/lib/dromap/editor-project-persistence";
import { useDromapProductStore } from "@/stores/dromap-product";
import { getDromapBasemapConfig } from "@/lib/dromap/basemap";
import { resolveDromapPreferences, type DromapDashboardViewPreference } from "@/lib/dromap/preferences";
import type { DromapPublicPublication } from "@/lib/dromap/publications";
import { useViewportPopover } from "@/editor/use-viewport-popover";
import styles from "./dashboard-project-card.module.css";

const DashboardProjectExportDialog = dynamic(() => import("./dashboard-project-export-dialog").then((module) => module.DashboardProjectExportDialog), { ssr: false });
const DashboardProjectPublicationDialog = dynamic(() => import("./dashboard-project-publication-dialog").then((module) => module.DashboardProjectPublicationDialog), { ssr: false });

function formatDate(value: string) {
  try {
    return new Intl.DateTimeFormat("fr-FR", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));
  } catch {
    return value;
  }
}

function projectLayout(viewMode: DromapDashboardViewPreference) {
  return viewMode === "list" ? "space-y-3" : "grid gap-5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4";
}

function previewSize(viewMode: DromapDashboardViewPreference) {
  return viewMode === "list" ? "h-36" : "aspect-[16/9]";
}

function ProjectListSkeleton({ viewMode = "grid" }: { viewMode?: DromapDashboardViewPreference }) {
  return (
    <div role="status" aria-label="Chargement des projets" className={projectLayout(viewMode)}>
      {Array.from({ length: viewMode === "list" ? 3 : 8 }, (_, index) => (
        <div key={index} aria-hidden="true" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className={`dromap-skeleton ${previewSize(viewMode)}`} />
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3">
            <div className="dromap-skeleton h-4 w-2/3 rounded-md" />
            <div className="dromap-skeleton h-9 w-9 rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  );
}

function ProjectCard({
  project,
  selectForSingleMap = false,
  viewMode = "grid",
  renameAnimation,
  onRenamed,
  publicPublication = null,
  onPublicationChanged,
}: {
  project: DromapProject;
  selectForSingleMap?: boolean;
  viewMode?: DromapDashboardViewPreference;
  renameAnimation?: number;
  onRenamed: (projectId: string) => void;
  publicPublication?: DromapPublicPublication | null;
  onPublicationChanged?: (publication: DromapPublicPublication | null) => void;
}) {
  const router = useRouter();
  const userMode = useDromapProductStore((state) => state.userMode);
  const duplicateProject = useDromapProductStore(
    (state) => state.duplicateProject,
  );
  const trashProject = useDromapProductStore((state) => state.trashProject);
  const renameProject = useDromapProductStore((state) => state.renameProject);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  const menuAnchorRef = useRef<HTMLButtonElement>(null);
  const menuPanelRef = useRef<HTMLDivElement>(null);
  const [duplicating, setDuplicating] = useState(false);
  const [duplicateError, setDuplicateError] = useState<string | null>(null);
  const [renameOpen, setRenameOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportVisited, setExportVisited] = useState(false);
  const [publicationOpen, setPublicationOpen] = useState(false);
  const [publicationVisited, setPublicationVisited] = useState(false);
  const [nameDraft, setNameDraft] = useState(project.name);
  const [thumbnail, setThumbnail] = useState<{ source: string; failed: boolean } | null>(null);

  useViewportPopover(menuOpen, menuAnchorRef, menuPanelRef, "below-end");

  useEffect(() => {
    if (!menuOpen) return;

    menuPanelRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node &&
          !menuPanelRef.current?.contains(event.target) &&
          !menuAnchorRef.current?.contains(event.target)) {
        setMenuOpen(false);
      }
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuAnchorRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [menuOpen]);

  const basemap = getDromapBasemapConfig(
    project.editorSnapshot?.basemapId ?? project.setup.basemapId,
  );

  const targetHref = selectForSingleMap && project.setupComplete
    ? `/pricing?purchase=single-map&projectId=${encodeURIComponent(project.id)}`
    : project.setupComplete
      ? `/projects/${project.id}/editor`
      : `/projects/${project.id}/setup`;

  const source = project.thumbnailDataUrl;
  const loaded = thumbnail?.source === source;

  async function handleDuplicate() {
    setDuplicating(true);
    setDuplicateError(null);
    setMenuOpen(false);
    try {
      const copyId = await duplicateProject(project.id);
      if (!copyId) {
        setDuplicateError(useDromapProductStore.getState().lastSyncError ?? "La copie n’a pas pu être créée.");
        return;
      }
      const copy = useDromapProductStore.getState().projects.find((item) => item.id === copyId);
      router.push(`/projects/${copyId}/${copy?.setupComplete ? "editor" : "setup"}`);
    } catch {
      setDuplicateError("La copie n’a pas pu être créée.");
    } finally {
      setDuplicating(false);
    }
  }

  return (
    <article className={`${styles.card} group relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm`}>
      <button
        type="button"
        onClick={() => router.push(targetHref)}
        aria-label={`Ouvrir le projet ${project.name}`}
        className="block w-full text-left"
      >
        <div className={`relative overflow-hidden bg-[#edf4f2] ${previewSize(viewMode)}`}>
          {source && !(loaded && thumbnail.failed) ? (
            <div className={`absolute inset-0 ${loaded ? "" : "dromap-skeleton"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={source}
                alt={`Aperçu du projet ${project.name}`}
                loading="lazy"
                decoding="async"
                onLoad={() => setThumbnail({ source, failed: false })}
                onError={() => setThumbnail({ source, failed: true })}
                className={`h-full w-full bg-slate-100 object-contain ${loaded ? "" : "opacity-0"}`}
              />
            </div>
          ) : (
            <div
              className="absolute inset-0 grid place-items-center px-5 text-center"
              style={{
                background:
                  basemap.kind === "solid"
                    ? basemap.background
                    : `linear-gradient(135deg, ${basemap.exportBackground}, #dbeafe)`,
              }}
            >
              <div className="rounded-xl border border-white/80 bg-white px-4 py-3 shadow-sm">
                <div className="text-xs font-bold uppercase tracking-wide text-teal-600">
                  Fond sélectionné
                </div>
                <div className="mt-1 font-black text-slate-950">{basemap.label}</div>
                <div className="mt-1 text-xs text-slate-500">
                  Le rendu réel apparaîtra après l’ouverture ou l’enregistrement du projet.
                </div>
              </div>
            </div>
          )}
          {selectForSingleMap && project.setupComplete ? (
            <div className="absolute right-3 top-3 rounded-full border border-emerald-200 bg-emerald-600 px-2.5 py-1 text-[11px] font-black text-white shadow-sm">
              Sélectionner cette carte
            </div>
          ) : null}
          {!selectForSingleMap && publicPublication ? (
            <div className="absolute right-3 top-3 rounded-full border border-emerald-200 bg-emerald-600 px-2.5 py-1 text-[11px] font-black text-white shadow-sm">
              Publique
            </div>
          ) : null}
          <div className="absolute left-3 top-3">
            <DromapStatusBadge
              status={project.status}
              label={getProjectStatusLabel(project, userMode)}
            />
          </div>
          <div className={`${styles.details} absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/75 via-slate-950/40 to-transparent px-3 pb-2 pt-6 text-white`}>
            <p className="truncate text-[11px] font-semibold">{project.creatorName}</p>
            <p className="text-[10px]">Créé le {formatDate(project.createdAt)}</p>
            <p className="text-[10px]">Modifié le {formatDate(project.updatedAt)}</p>
          </div>
        </div>
      </button>

      <div className="relative flex items-center justify-between border-t border-slate-100 px-4 py-3">
        <button
          type="button"
          onClick={() => router.push(targetHref)}
          className="min-w-0 flex-1 text-left focus-visible:rounded focus-visible:outline-2 focus-visible:outline-teal-600"
          aria-label={`Ouvrir le projet ${project.name}`}
        >
          <motion.h2
            key={renameAnimation}
            initial={renameAnimation === undefined ? false : { opacity: 0.55, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="truncate text-sm font-black text-slate-950"
          >
            {project.name}
          </motion.h2>
          {!project.setupComplete ? (
            <span className="text-xs text-slate-500">Étape {project.setup.currentStep} sur 4</span>
          ) : null}
        </button>
        {!selectForSingleMap ? (
          <button
            ref={menuAnchorRef}
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 bg-white font-black text-slate-700 transition hover:bg-slate-100"
            aria-label={`Actions pour ${project.name}`}
            aria-expanded={menuOpen}
            aria-controls={menuOpen ? menuId : undefined}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor">
              <circle cx="5" cy="12" r="1.8" />
              <circle cx="12" cy="12" r="1.8" />
              <circle cx="19" cy="12" r="1.8" />
            </svg>
          </button>
        ) : (
          <span className="text-xs font-black text-emerald-700">
            {project.setupComplete ? "Choisir" : "Configuration à terminer"}
          </span>
        )}

        {!selectForSingleMap && menuOpen ? createPortal(
          <div
            ref={menuPanelRef}
            id={menuId}
            role="group"
            aria-label={`Actions pour ${project.name}`}
            className="dromap-window fixed z-[1400] w-56 overflow-y-auto overscroll-contain border border-slate-200 bg-white p-1.5 text-sm"
          >
            <button
              type="button"
              onClick={() => void handleDuplicate()}
              className="w-full rounded-lg px-3 py-2 text-left hover:bg-slate-100 disabled:text-slate-400"
              disabled={userMode === "guest" || duplicating}
              title={userMode === "guest" ? "Un compte est nécessaire pour dupliquer un projet." : undefined}
            >
              Dupliquer le projet {userMode === "guest" ? "🔒" : ""}
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setNameDraft(project.name);
                setRenameOpen(true);
              }}
              className="w-full rounded-lg px-3 py-2 text-left hover:bg-slate-100"
            >
              Renommer
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setInfoOpen(true);
              }}
              className="w-full rounded-lg px-3 py-2 text-left hover:bg-slate-100"
            >
              Informations
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setExportVisited(true);
                setExportOpen(true);
              }}
              className="w-full rounded-lg px-3 py-2 text-left hover:bg-slate-100"
              title="Choisir directement un format de téléchargement ou d’export, sans ouvrir le projet."
            >
              Télécharger / exporter
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setPublicationVisited(true);
                setPublicationOpen(true);
              }}
              className="w-full rounded-lg px-3 py-2 text-left hover:bg-slate-100"
              title="Publier une version en lecture seule dans la bibliothèque publique DroMap."
            >
              {publicPublication ? "Gérer la publication" : "Publier la carte"}
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                trashProject(project.id);
              }}
              className="w-full rounded-lg px-3 py-2 text-left text-red-700 hover:bg-red-50"
            >
              Déplacer vers la corbeille
            </button>
          </div>,
          document.body,
        ) : null}
      </div>

      {duplicating ? <p role="status" className="px-4 pb-3 text-xs text-slate-600">Duplication du projet…</p> : null}
      {duplicateError ? <p role="alert" className="px-4 pb-3 text-xs text-red-700">{duplicateError}</p> : null}

      {exportVisited ? (
        <DashboardProjectExportDialog
          open={exportOpen}
          projectId={project.id}
          projectName={project.name}
          userMode={userMode}
          onClose={() => setExportOpen(false)}
        />
      ) : null}

      {publicationVisited ? (
        <DashboardProjectPublicationDialog
          open={publicationOpen}
          projectId={project.id}
          projectName={project.name}
          onClose={() => setPublicationOpen(false)}
          onPublicationChanged={onPublicationChanged}
        />
      ) : null}

      <DromapDialog
        open={infoOpen}
        title="Informations du projet"
        description="Détails du projet et contenu principal enregistré."
        onClose={() => setInfoOpen(false)}
        footer={
          <DromapButton variant="primary" onClick={() => setInfoOpen(false)}>
            Fermer
          </DromapButton>
        }
      >
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-500">Créateur</dt>
            <dd className="mt-1 font-semibold text-slate-900">{project.creatorName}</dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-500">État</dt>
            <dd className="mt-1 font-semibold text-slate-900">
              {getProjectStatusLabel(project, userMode)}
            </dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-500">Création</dt>
            <dd className="mt-1 font-semibold text-slate-900">{formatDate(project.createdAt)}</dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-500">Dernière modification</dt>
            <dd className="mt-1 font-semibold text-slate-900">{formatDate(project.updatedAt)}</dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-500">Fond</dt>
            <dd className="mt-1 break-words font-semibold text-slate-900">
              {project.editorSnapshot?.basemapId ?? project.setup.basemapId}
            </dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-500">Zone de travail</dt>
            <dd className="mt-1 font-semibold text-slate-900">
              {(project.editorSnapshot?.workspaceBounds ??
                project.setup.workspaceBounds)
                ? "Définie"
                : "Non définie"}
            </dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-500">Calques DroMap</dt>
            <dd className="mt-1 font-semibold text-slate-900">
              {project.contentLoaded === false ? "Chargé à l’ouverture" : project.editorSnapshot?.layers?.length ?? 0}
            </dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-500">Objets / GeoJSON</dt>
            <dd className="mt-1 font-semibold text-slate-900">
              {project.contentLoaded === false ? "Chargé à l’ouverture" : `${project.editorSnapshot?.features.length ?? 0} objet(s) · ${project.editorSnapshot?.geoJsonLayers?.length ?? 0} calque(s) GeoJSON`}
            </dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-500">Accès</dt>
            <dd className="mt-1 font-semibold text-slate-900">
              {userMode === "guest" ? "Privé · enregistré sur cet appareil" : "Privé · enregistré en ligne"}
            </dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-500">Format de rendu</dt>
            <dd className="mt-1 font-semibold text-slate-900">
              {project.contentLoaded === false ? "Chargé à l’ouverture" : project.editorSnapshot?.exportSettings?.exportFormat ?? "Automatique"}
            </dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-500">Marqueurs personnalisés</dt>
            <dd className="mt-1 font-semibold text-slate-900">
              {project.contentLoaded === false ? "Chargé à l’ouverture" : project.editorSnapshot?.customMarkers?.length ?? 0}
            </dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-500">Fichier de projet importé</dt>
            <dd className="mt-1 break-words font-semibold text-slate-900">
              {project.importedFileName ?? "Aucun"}
            </dd>
          </div>
        </dl>
      </DromapDialog>

      <DromapDialog
        open={renameOpen}
        title="Renommer le projet"
        onClose={() => setRenameOpen(false)}
        footer={
          <>
            <DromapButton onClick={() => setRenameOpen(false)}>Annuler</DromapButton>
            <DromapButton
              variant="primary"
              onClick={() => {
                renameProject(project.id, nameDraft);
                if ((nameDraft.trim() || "Projet sans titre") !== project.name) onRenamed(project.id);
                setRenameOpen(false);
              }}
            >
              Enregistrer
            </DromapButton>
          </>
        }
      >
        <label className="block text-sm font-semibold text-slate-800" htmlFor={`rename-${project.id}`}>
          Nom du projet
        </label>
        <input
          id={`rename-${project.id}`}
          value={nameDraft}
          onChange={(event) => setNameDraft(event.target.value)}
          className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base font-semibold text-slate-950 caret-teal-600 shadow-inner outline-none placeholder:text-slate-400 focus:border-teal-500 focus:ring-4 focus:ring-teal-100"
          autoFocus
        />
      </DromapDialog>
    </article>
  );
}

function DashboardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const selectForSingleMap = searchParams.get("selectFor") === "single-map";
  const allProjects = useDromapProductStore((state) => state.projects);
  const loadingProjects = useDromapProductStore((state) => state.pendingProjectLists > 0);
  const accountPreferences = useDromapProductStore((state) => state.accountPreferences);
  const resolvedPreferences = useMemo(
    () => resolveDromapPreferences(accountPreferences),
    [accountPreferences],
  );
  const systemReduceMotion = useReducedMotion();
  const animateRename = !systemReduceMotion && !resolvedPreferences.reduceMotion;
  const [lastRename, setLastRename] = useState<{ projectId: string; version: number } | null>(null);
  const projects = useMemo(() => {
    const sortPreference = resolvedPreferences.projectSort;
    const visibleProjects = allProjects.filter((project) => project.status !== "trashed");

    if (sortPreference === "name-asc") {
      return visibleProjects.sort((a, b) =>
        a.name.localeCompare(b.name, "fr", { sensitivity: "base" }),
      );
    }

    if (sortPreference === "created-desc") {
      return visibleProjects.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }

    return visibleProjects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [allProjects, resolvedPreferences.projectSort]);
  const userMode = useDromapProductStore((state) => state.userMode);
  const createProject = useDromapProductStore((state) => state.createProject);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [replaceDialogOpen, setReplaceDialogOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<"new" | "import" | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    projectName: string;
    snapshot: DromapEditorProjectSnapshot;
  } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [openingNewProject, setOpeningNewProject] = useState(false);
  const [publicationsByProjectId, setPublicationsByProjectId] = useState<Record<string, DromapPublicPublication>>({});

  useEffect(() => {
    let cancelled = false;
    if (userMode !== "authenticated") {
      setPublicationsByProjectId({});
      return () => { cancelled = true; };
    }
    void fetch("/api/dromap/publications/mine", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    })
      .then(async (response) => {
        const payload = (await response.json().catch(() => null)) as
          | { publications?: Array<{ projectId: string; slug: string; title?: string; publishedAt?: string; updatedAt?: string }> }
          | null;
        if (cancelled || !response.ok || !Array.isArray(payload?.publications)) return;
        const next: Record<string, DromapPublicPublication> = {};
        for (const item of payload.publications) {
          if (!item?.projectId || !item.slug) continue;
          next[item.projectId] = {
            slug: item.slug,
            title: item.title ?? "Carte publique",
            description: "",
            authorName: null,
            tags: [],
            thumbnailDataUrl: "",
            accessMode: "read-only",
            allowCreatorCreditRemoval: false,
            creatorCreditName: null,
            publishedAt: item.publishedAt ?? "",
            updatedAt: item.updatedAt ?? "",
          };
        }
        setPublicationsByProjectId(next);
      })
      .catch(() => null);
    return () => { cancelled = true; };
  }, [userMode]);

  function startNewProject(replaceGuestProject = false) {
    if (openingNewProject) return;
    setImportError(null);
    const id = createProject({ replaceGuestProject });
    if (!id && userMode === "guest") {
      setPendingAction("new");
      setReplaceDialogOpen(true);
      return;
    }
    if (!id) {
      setOpeningNewProject(false);
      setImportError(useDromapProductStore.getState().lastSyncError ?? "Le projet n’a pas pu être créé.");
      return;
    }
    if (id) {
      setOpeningNewProject(true);
      const createdProject = useDromapProductStore.getState().projects.find((project) => project.id === id);
      router.push(createdProject?.setupComplete ? `/projects/${id}/editor` : `/projects/${id}/setup`);
    }
  }

  function requestImport() {
    if (userMode === "guest" && projects.length > 0) {
      setPendingAction("import");
      setReplaceDialogOpen(true);
      return;
    }
    fileInputRef.current?.click();
  }

  async function handleImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0] ?? null;
    event.currentTarget.value = "";
    if (!file) return;

    try {
      setImportError(null);
      const [{ parseDromapProjectJson }, contents] = await Promise.all([
        import("@/editor/project-file-import"),
        file.text(),
      ]);
      const imported = parseDromapProjectJson(contents);
      const snapshot = createDromapEditorSnapshotFromImportedProject(imported);
      const baseName = file.name.replace(/\.(json|dromap)$/i, "").trim();
      setPendingImport({
        fileName: file.name,
        projectName: baseName || "Projet DroMap importé",
        snapshot,
      });
    } catch (error) {
      setImportError(
        error instanceof Error ? error.message : "Import du projet impossible.",
      );
    }
  }

  function confirmPendingImport() {
    if (!pendingImport) return;

    const id = createProject({
      name: pendingImport.projectName,
      replaceGuestProject: userMode === "guest",
      setupComplete: true,
      snapshot: pendingImport.snapshot,
      importedFileName: pendingImport.fileName,
    });

    if (!id) {
      setImportError("Le projet n’a pas pu être créé.");
      setPendingImport(null);
      return;
    }

    setPendingImport(null);
    router.push(`/projects/${id}/editor`);
  }

  return (
    <DromapProductShell
      title="Mes projets"
      description={
        userMode === "guest"
          ? "Un projet temporaire est conservé sur cet appareil."
          : "Tes projets sauvegardés en ligne."
      }
      actions={
        selectForSingleMap ? undefined : (
          <>
            <DromapButton onClick={requestImport}>Importer un Projet DroMap</DromapButton>
            <DromapButton variant="primary" onClick={() => startNewProject(false)}>
              Nouveau projet
            </DromapButton>
          </>
        )
      }
    >
      {openingNewProject ? (
        <div className="fixed inset-0 z-[10000] grid place-items-center bg-slate-50 p-6" role="status" aria-live="polite" aria-label="Ouverture du nouveau projet">
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-6 py-5 text-sm font-semibold text-slate-700 shadow-lg">
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-teal-600 border-t-transparent" aria-hidden="true" />
            Ouverture du nouveau projet…
          </div>
        </div>
      ) : null}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.dromap,application/json"
        onChange={handleImport}
        className="hidden"
      />

      {selectForSingleMap ? (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm text-emerald-950">
          <div>
            <strong className="block font-black">Choisis la carte à débloquer pour 3 €</strong>
            <span className="mt-0.5 block text-xs leading-5 text-emerald-800">
              Clique sur un projet configuré. Tu reviendras ensuite sur la formule Export Max pour cette carte.
            </span>
          </div>
          <DromapButton onClick={() => router.push("/pricing")}>Annuler</DromapButton>
        </div>
      ) : null}

      {importError ? (
        <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {importError}
        </div>
      ) : null}

      {projects.length === 0 && userMode === "authenticated" && loadingProjects ? (
        <ProjectListSkeleton viewMode={resolvedPreferences.dashboardView} />
      ) : projects.length === 0 ? (
        <DromapEmptyState
          title="Crée ta première carte"
          description=""
          action={
            <DromapButton variant="primary" onClick={() => startNewProject(false)}>
              Nouveau projet
            </DromapButton>
          }
          icon="⌖"
        />
      ) : (
        <div className={projectLayout(resolvedPreferences.dashboardView)}>
          {projects.map((project) => (
            <motion.div
              key={project.id}
              layout={animateRename ? "position" : false}
              layoutDependency={lastRename?.version ?? 0}
              transition={{ layout: { duration: 0.26, ease: "easeOut" } }}
              className="relative min-w-0 hover:z-10 focus-within:z-10"
            >
              <ProjectCard
                project={project}
                selectForSingleMap={selectForSingleMap}
                viewMode={resolvedPreferences.dashboardView}
                renameAnimation={animateRename && lastRename?.projectId === project.id ? lastRename.version : undefined}
                onRenamed={(projectId) => setLastRename((previous) => ({
                  projectId,
                  version: (previous?.version ?? 0) + 1,
                }))}
                publicPublication={publicationsByProjectId[project.id] ?? null}
                onPublicationChanged={(publication) =>
                  setPublicationsByProjectId((current) => {
                    const next = { ...current };
                    if (publication) next[project.id] = publication;
                    else delete next[project.id];
                    return next;
                  })
                }
              />
            </motion.div>
          ))}
        </div>
      )}

      <DromapDialog
        open={pendingImport !== null}
        title="Importer ce Projet DroMap ?"
        description="Vérifie le contenu détecté avant de créer le projet et d’ouvrir l’éditeur."
        onClose={() => setPendingImport(null)}
        maxWidthClassName="max-w-2xl"
        footer={
          <>
            <DromapButton onClick={() => setPendingImport(null)}>
              Annuler
            </DromapButton>
            <DromapButton variant="primary" onClick={confirmPendingImport}>
              Ouvrir le projet
            </DromapButton>
          </>
        }
      >
        {pendingImport ? (
          <div className="space-y-4">
            <div>
              <label
                htmlFor="imported-project-name"
                className="text-sm font-semibold text-slate-800"
              >
                Nom du projet
              </label>
              <input
                id="imported-project-name"
                value={pendingImport.projectName}
                onChange={(event) =>
                  setPendingImport((current) =>
                    current
                      ? { ...current, projectName: event.target.value }
                      : current,
                  )
                }
                className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2.5 outline-none focus:border-teal-500 focus:ring-4 focus:ring-teal-100"
              />
            </div>

            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-xs font-semibold text-slate-500">Fichier</dt>
                <dd className="mt-1 break-all font-semibold text-slate-900">
                  {pendingImport.fileName}
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-xs font-semibold text-slate-500">Fond</dt>
                <dd className="mt-1 font-semibold text-slate-900">
                  {pendingImport.snapshot.basemapId ?? "Fond par défaut"}
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-xs font-semibold text-slate-500">Zone</dt>
                <dd className="mt-1 font-semibold text-slate-900">
                  {pendingImport.snapshot.workspaceBounds ? "Définie" : "Absente"}
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-xs font-semibold text-slate-500">Objets</dt>
                <dd className="mt-1 font-semibold text-slate-900">
                  {pendingImport.snapshot.features.length.toLocaleString("fr-FR")}
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-xs font-semibold text-slate-500">Calques DroMap</dt>
                <dd className="mt-1 font-semibold text-slate-900">
                  {pendingImport.snapshot.layers?.length ?? 0}
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-xs font-semibold text-slate-500">Calques GeoJSON</dt>
                <dd className="mt-1 font-semibold text-slate-900">
                  {pendingImport.snapshot.geoJsonLayers?.length ?? 0}
                </dd>
              </div>
            </dl>

            {!pendingImport.snapshot.workspaceBounds ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm leading-6 text-amber-900">
                Le fichier ne contient pas de zone exploitable. L’éditeur pourra
                s’ouvrir, mais une zone devra être définie avant l’export visuel.
              </div>
            ) : null}
          </div>
        ) : null}
      </DromapDialog>

      <DromapDialog
        open={replaceDialogOpen}
        title="Remplacer le projet temporaire ?"
        description="Le mode invité ne conserve qu’un seul projet actif sur cet appareil."
        onClose={() => {
          setReplaceDialogOpen(false);
          setPendingAction(null);
        }}
        footer={
          <>
            <DromapButton
              onClick={() => {
                setReplaceDialogOpen(false);
                setPendingAction(null);
              }}
            >
              Annuler
            </DromapButton>
            <DromapButton
              variant="danger"
              onClick={() => {
                const action = pendingAction;
                setReplaceDialogOpen(false);
                setPendingAction(null);
                if (action === "new") startNewProject(true);
                if (action === "import") fileInputRef.current?.click();
              }}
            >
              Remplacer le projet
            </DromapButton>
            <DromapButton
              variant="primary"
              onClick={() => {
                setReplaceDialogOpen(false);
                setPendingAction(null);
                router.push("/signup?returnTo=%2Fdashboard");
              }}
            >
              Créer un compte
            </DromapButton>
          </>
        }
      >
        <p className="text-sm leading-6 text-slate-700">
          Remplacer supprimera le projet temporaire actif après confirmation.
          Créer un compte permet de conserver le projet actuel et d’en créer plusieurs,
          avec sauvegarde en ligne.
        </p>
      </DromapDialog>
    </DromapProductShell>
  );
}

export function DromapDashboardClient() {
  return (
    <DromapProductBootstrap
      loadingFallback={
        <div className="min-h-screen bg-[#f7f9f8] p-4 sm:p-6 lg:p-7">
          <div className="dromap-skeleton mb-6 h-6 w-40 rounded-md" aria-hidden="true" />
          <ProjectListSkeleton />
        </div>
      }
    >
      <DashboardContent />
    </DromapProductBootstrap>
  );
}
