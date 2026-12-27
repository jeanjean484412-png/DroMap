"use client";

import { useLanguage } from "./language-provider";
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
import { singleMapPrice } from "@/lib/dromap/plans";
import { getDromapBasemapConfig } from "@/lib/dromap/basemap";
import { resolveDromapPreferences, type DromapDashboardViewPreference } from "@/lib/dromap/preferences";
import type { DromapPublicPublication } from "@/lib/dromap/publications";
import { useViewportPopover } from "@/editor/use-viewport-popover";
import styles from "./dashboard-project-card.module.css";

const DashboardProjectExportDialog = dynamic(() => import("./dashboard-project-export-dialog").then((module) => module.DashboardProjectExportDialog), { ssr: false });
const DashboardProjectPublicationDialog = dynamic(() => import("./dashboard-project-publication-dialog").then((module) => module.DashboardProjectPublicationDialog), { ssr: false });

function projectLayout(viewMode: DromapDashboardViewPreference) {
  return viewMode === "list" ? "space-y-3" : "grid gap-5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4";
}

function previewSize(viewMode: DromapDashboardViewPreference) {
  return viewMode === "list" ? "h-36" : "aspect-[16/9]";
}

function ProjectListSkeleton({ viewMode = "grid" }: { viewMode?: DromapDashboardViewPreference }) {
  const { messages: { dashboard } } = useLanguage();
  return (
    <div role="status" aria-label={dashboard.loading} className={projectLayout(viewMode)}>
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
  const { displayProjectName, formatDate, locale, messages: { dashboard, status } } = useLanguage();
  const projectName = displayProjectName(project.name);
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
        setDuplicateError(useDromapProductStore.getState().lastSyncError ?? dashboard.duplicateError);
        return;
      }
      const copy = useDromapProductStore.getState().projects.find((item) => item.id === copyId);
      router.push(`/projects/${copyId}/${copy?.setupComplete ? "editor" : "setup"}`);
    } catch {
      setDuplicateError(dashboard.duplicateError);
    } finally {
      setDuplicating(false);
    }
  }

  return (
    <article className={`${styles.card} group relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm`}>
      <button
        type="button"
        onClick={() => router.push(targetHref)}
        aria-label={dashboard.open(projectName)}
        className="block w-full text-left"
      >
        <div className={`relative overflow-hidden bg-[#edf4f2] ${previewSize(viewMode)}`}>
          {source && !(loaded && thumbnail.failed) ? (
            <div className={`absolute inset-0 ${loaded ? "" : "dromap-skeleton"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={source}
                alt={dashboard.preview(projectName)}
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
                  {dashboard.basemap}
                </div>
                <div className="mt-1 font-black text-slate-950">{basemap.label}</div>
                <div className="mt-1 text-xs text-slate-500">
                  {dashboard.previewHint}
                </div>
              </div>
            </div>
          )}
          {selectForSingleMap && project.setupComplete ? (
            <div className="absolute right-3 top-3 rounded-full border border-emerald-200 bg-emerald-600 px-2.5 py-1 text-[11px] font-black text-white shadow-sm">
              {dashboard.select}
            </div>
          ) : null}
          {!selectForSingleMap && publicPublication ? (
            <div className="absolute right-3 top-3 rounded-full border border-emerald-200 bg-emerald-600 px-2.5 py-1 text-[11px] font-black text-white shadow-sm">
              {dashboard.public}
            </div>
          ) : null}
          <div className="absolute left-3 top-3">
            <DromapStatusBadge
              status={project.status}
              label={getProjectStatusLabel(project, userMode, status)}
            />
          </div>
          <div className={`${styles.details} absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/75 via-slate-950/40 to-transparent px-3 pb-2 pt-6 text-white`}>
            <p className="truncate text-[11px] font-semibold">{project.creatorName}</p>
            <p className="text-[10px]">{dashboard.createdAt(formatDate(project.createdAt))}</p>
            <p className="text-[10px]">{dashboard.updatedAt(formatDate(project.updatedAt))}</p>
          </div>
        </div>
      </button>

      <div className="relative flex items-center justify-between border-t border-slate-100 px-4 py-3">
        <button
          type="button"
          onClick={() => router.push(targetHref)}
          className="min-w-0 flex-1 text-left focus-visible:rounded focus-visible:outline-2 focus-visible:outline-teal-600"
          aria-label={dashboard.open(projectName)}
        >
          <motion.h2
            key={renameAnimation}
            initial={renameAnimation === undefined ? false : { opacity: 0.55, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="truncate text-sm font-black text-slate-950"
          >
            {projectName}
          </motion.h2>
          {!project.setupComplete ? (
            <span className="text-xs text-slate-500">{dashboard.step(project.setup.currentStep)}</span>
          ) : null}
        </button>
        {!selectForSingleMap ? (
          <button
            ref={menuAnchorRef}
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 bg-white font-black text-slate-700 transition hover:bg-slate-100"
            aria-label={dashboard.actions(projectName)}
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
            {project.setupComplete ? dashboard.choose : dashboard.unfinished}
          </span>
        )}

        {!selectForSingleMap && menuOpen ? createPortal(
          <div
            ref={menuPanelRef}
            id={menuId}
            role="group"
            aria-label={dashboard.actions(projectName)}
            className="dromap-window fixed z-[1400] w-56 overflow-y-auto overscroll-contain border border-slate-200 bg-white p-1.5 text-sm"
          >
            <button
              type="button"
              onClick={() => void handleDuplicate()}
              className="w-full rounded-lg px-3 py-2 text-left hover:bg-slate-100 disabled:text-slate-400"
              disabled={userMode === "guest" || duplicating}
              title={userMode === "guest" ? dashboard.duplicateHint : undefined}
            >
              {dashboard.duplicate} {userMode === "guest" ? "🔒" : ""}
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
              {dashboard.rename}
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setInfoOpen(true);
              }}
              className="w-full rounded-lg px-3 py-2 text-left hover:bg-slate-100"
            >
              {dashboard.info}
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setExportVisited(true);
                setExportOpen(true);
              }}
              className="w-full rounded-lg px-3 py-2 text-left hover:bg-slate-100"
              title={dashboard.exportHint}
            >
              {dashboard.export}
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setPublicationVisited(true);
                setPublicationOpen(true);
              }}
              className="w-full rounded-lg px-3 py-2 text-left hover:bg-slate-100"
              title={dashboard.publishHint}
            >
              {publicPublication ? dashboard.manage : dashboard.publish}
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                trashProject(project.id);
              }}
              className="w-full rounded-lg px-3 py-2 text-left text-red-700 hover:bg-red-50"
            >
              {dashboard.trash}
            </button>
          </div>,
          document.body,
        ) : null}
      </div>

      {duplicating ? <p role="status" className="px-4 pb-3 text-xs text-slate-600">{dashboard.duplicating}</p> : null}
      {duplicateError ? <p role="alert" className="px-4 pb-3 text-xs text-red-700">{duplicateError}</p> : null}

      {exportVisited ? (
        <DashboardProjectExportDialog
          open={exportOpen}
          projectId={project.id}
          projectName={projectName}
          userMode={userMode}
          onClose={() => setExportOpen(false)}
        />
      ) : null}

      {publicationVisited ? (
        <DashboardProjectPublicationDialog
          open={publicationOpen}
          projectId={project.id}
          projectName={projectName}
          onClose={() => setPublicationOpen(false)}
          onPublicationChanged={onPublicationChanged}
        />
      ) : null}

      <DromapDialog
        open={infoOpen}
        title={dashboard.details}
        description={dashboard.detailsIntro}
        onClose={() => setInfoOpen(false)}
        footer={
          <DromapButton variant="primary" onClick={() => setInfoOpen(false)}>
            {dashboard.close}
          </DromapButton>
        }
      >
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-500">{dashboard.creator}</dt>
            <dd className="mt-1 font-semibold text-slate-900">{project.creatorName}</dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-500">{dashboard.status}</dt>
            <dd className="mt-1 font-semibold text-slate-900">
              {getProjectStatusLabel(project, userMode, status)}
            </dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-500">{dashboard.created}</dt>
            <dd className="mt-1 font-semibold text-slate-900">{formatDate(project.createdAt)}</dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-500">{dashboard.updated}</dt>
            <dd className="mt-1 font-semibold text-slate-900">{formatDate(project.updatedAt)}</dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-500">{dashboard.background}</dt>
            <dd className="mt-1 break-words font-semibold text-slate-900">
              {project.editorSnapshot?.basemapId ?? project.setup.basemapId}
            </dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-500">{dashboard.workspace}</dt>
            <dd className="mt-1 font-semibold text-slate-900">
              {(project.editorSnapshot?.workspaceBounds ??
                project.setup.workspaceBounds)
                ? dashboard.defined
                : dashboard.undefined}
            </dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-500">{dashboard.layers}</dt>
            <dd className="mt-1 font-semibold text-slate-900">
              {project.contentLoaded === false ? dashboard.loaded : (project.editorSnapshot?.layers?.length ?? 0).toLocaleString(locale)}
            </dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-500">{dashboard.objects}</dt>
            <dd className="mt-1 font-semibold text-slate-900">
              {project.contentLoaded === false ? dashboard.loaded : dashboard.counts(
                (project.editorSnapshot?.features.length ?? 0).toLocaleString(locale),
                (project.editorSnapshot?.geoJsonLayers?.length ?? 0).toLocaleString(locale),
              )}
            </dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-500">{dashboard.access}</dt>
            <dd className="mt-1 font-semibold text-slate-900">
              {userMode === "guest" ? dashboard.local : dashboard.online}
            </dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-500">{dashboard.format}</dt>
            <dd className="mt-1 font-semibold text-slate-900">
              {project.contentLoaded === false ? dashboard.loaded : project.editorSnapshot?.exportSettings?.exportFormat ?? dashboard.automatic}
            </dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-500">{dashboard.markers}</dt>
            <dd className="mt-1 font-semibold text-slate-900">
              {project.contentLoaded === false ? dashboard.loaded : (project.editorSnapshot?.customMarkers?.length ?? 0).toLocaleString(locale)}
            </dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-500">{dashboard.imported}</dt>
            <dd className="mt-1 break-words font-semibold text-slate-900">
              {project.importedFileName ?? dashboard.none}
            </dd>
          </div>
        </dl>
      </DromapDialog>

      <DromapDialog
        open={renameOpen}
        title={dashboard.renameTitle}
        onClose={() => setRenameOpen(false)}
        footer={
          <>
            <DromapButton onClick={() => setRenameOpen(false)}>{dashboard.cancel}</DromapButton>
            <DromapButton
              variant="primary"
              onClick={() => {
                renameProject(project.id, nameDraft);
                if ((nameDraft.trim() || "Projet sans titre") !== project.name) onRenamed(project.id);
                setRenameOpen(false);
              }}
            >
              {dashboard.save}
            </DromapButton>
          </>
        }
      >
        <label className="block text-sm font-semibold text-slate-800" htmlFor={`rename-${project.id}`}>
          {dashboard.name}
        </label>
        <input
          id={`rename-${project.id}`}
          value={displayProjectName(nameDraft)}
          onChange={(event) => setNameDraft(event.target.value)}
          className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base font-semibold text-slate-950 caret-teal-600 shadow-inner outline-none placeholder:text-slate-400 focus:border-teal-500 focus:ring-4 focus:ring-teal-100"
          autoFocus
        />
      </DromapDialog>
    </article>
  );
}

function DashboardContent() {
  const { language, locale, formatEuro, messages: { dashboard } } = useLanguage();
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
      setImportError(useDromapProductStore.getState().lastSyncError ?? dashboard.createError);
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
        error instanceof Error ? error.message : dashboard.importError,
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
      setImportError(dashboard.createError);
      setPendingImport(null);
      return;
    }

    setPendingImport(null);
    router.push(`/projects/${id}/editor`);
  }

  return (
    <DromapProductShell
      lang={language}
      title={dashboard.title}
      description={
        userMode === "guest"
          ? dashboard.guest
          : dashboard.account
      }
      actions={
        selectForSingleMap ? undefined : (
          <>
            <DromapButton onClick={requestImport}>{dashboard.import}</DromapButton>
            <DromapButton variant="primary" onClick={() => startNewProject(false)}>
              {dashboard.newProject}
            </DromapButton>
          </>
        )
      }
    >
      {openingNewProject ? (
        <div className="fixed inset-0 z-[10000] grid place-items-center bg-slate-50 p-6" role="status" aria-live="polite" aria-label={dashboard.opening}>
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-6 py-5 text-sm font-semibold text-slate-700 shadow-lg">
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-teal-600 border-t-transparent" aria-hidden="true" />
            {dashboard.openingStatus}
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
            <strong className="block font-black">{dashboard.unlock(formatEuro(singleMapPrice))}</strong>
            <span className="mt-0.5 block text-xs leading-5 text-emerald-800">
              {dashboard.unlockIntro}
            </span>
          </div>
          <DromapButton onClick={() => router.push(`/${language}/pricing`)}>{dashboard.cancel}</DromapButton>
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
          title={dashboard.first}
          description=""
          action={
            <DromapButton variant="primary" onClick={() => startNewProject(false)}>
              {dashboard.newProject}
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
        title={dashboard.importTitle}
        description={dashboard.importIntro}
        onClose={() => setPendingImport(null)}
        maxWidthClassName="max-w-2xl"
        footer={
          <>
            <DromapButton onClick={() => setPendingImport(null)}>
              {dashboard.cancel}
            </DromapButton>
            <DromapButton variant="primary" onClick={confirmPendingImport}>
              {dashboard.openProject}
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
                {dashboard.name}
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
                <dt className="text-xs font-semibold text-slate-500">{dashboard.file}</dt>
                <dd className="mt-1 break-all font-semibold text-slate-900">
                  {pendingImport.fileName}
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-xs font-semibold text-slate-500">{dashboard.background}</dt>
                <dd className="mt-1 font-semibold text-slate-900">
                  {pendingImport.snapshot.basemapId ?? dashboard.defaultBasemap}
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-xs font-semibold text-slate-500">{dashboard.zone}</dt>
                <dd className="mt-1 font-semibold text-slate-900">
                  {pendingImport.snapshot.workspaceBounds ? dashboard.defined : dashboard.missing}
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-xs font-semibold text-slate-500">{dashboard.features}</dt>
                <dd className="mt-1 font-semibold text-slate-900">
                  {pendingImport.snapshot.features.length.toLocaleString(locale)}
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-xs font-semibold text-slate-500">{dashboard.layers}</dt>
                <dd className="mt-1 font-semibold text-slate-900">
                  {(pendingImport.snapshot.layers?.length ?? 0).toLocaleString(locale)}
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-xs font-semibold text-slate-500">{dashboard.geojson}</dt>
                <dd className="mt-1 font-semibold text-slate-900">
                  {(pendingImport.snapshot.geoJsonLayers?.length ?? 0).toLocaleString(locale)}
                </dd>
              </div>
            </dl>

            {!pendingImport.snapshot.workspaceBounds ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm leading-6 text-amber-900">
                {dashboard.noArea}
              </div>
            ) : null}
          </div>
        ) : null}
      </DromapDialog>

      <DromapDialog
        open={replaceDialogOpen}
        title={dashboard.replaceTitle}
        description={dashboard.replaceIntro}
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
              {dashboard.cancel}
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
              {dashboard.replace}
            </DromapButton>
            <DromapButton
              variant="primary"
              onClick={() => {
                setReplaceDialogOpen(false);
                setPendingAction(null);
                router.push(`/${language}/signup?returnTo=%2Fdashboard`);
              }}
            >
              {dashboard.signup}
            </DromapButton>
          </>
        }
      >
        <p className="text-sm leading-6 text-slate-700">
          {dashboard.replaceWarning}
          {dashboard.signupHint}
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
