"use client";

import { useLanguage } from "./language-provider";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useMemo, useRef, useState } from "react";
import { DROMAP_BETA } from "@/lib/dromap/release-mode";

import { DromapProductBootstrap } from "./product-bootstrap";
import { DromapProductShell } from "./product-shell";
import { DromapButton } from "@/components/dromap-ui/button";
import { DromapDialog } from "@/components/dromap-ui/dialog";
import { DromapEmptyState } from "@/components/dromap-ui/empty-state";
import {
  DROMAP_TRASH_RETENTION_DAYS,
  getDromapTrashDeletionAt,
  getDromapTrashRemainingDays,
} from "@/lib/dromap/product";
import { useDromapProductStore } from "@/stores/dromap-product";

const DELETE_HOLD_MS = 1500;

function HoldToDeleteButton({ label, onConfirm }: { label: string; onConfirm: () => void }) {
  const press = useRef<{ input: number | string; startedAt: number } | null>(null);
  const [holding, setHolding] = useState(false);

  function start(input: number | string) {
    if (press.current) return;
    press.current = { input, startedAt: performance.now() };
    setHolding(true);
  }

  function cancel() {
    press.current = null;
    setHolding(false);
  }

  function release(input: number | string) {
    if (press.current?.input !== input) return;
    const confirmed = performance.now() - press.current.startedAt >= DELETE_HOLD_MS;
    cancel();
    if (confirmed) onConfirm();
  }

  return (
    <DromapButton
      variant="danger"
      className="relative touch-none select-none overflow-hidden"
      onPointerDown={(event) => {
        if (event.isPrimary && event.button === 0) {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
          start(event.pointerId);
        }
      }}
      onPointerUp={(event) => release(event.pointerId)}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onBlur={cancel}
      onKeyDown={(event) => {
        if (event.key !== " " && event.key !== "Enter") return;
        event.preventDefault();
        if (!event.repeat) start(event.key);
      }}
      onKeyUp={(event) => {
        if (event.key !== " " && event.key !== "Enter") return;
        event.preventDefault();
        release(event.key);
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 origin-left bg-red-800 ${holding ? "scale-x-100 motion-safe:transition-transform motion-safe:ease-linear" : "scale-x-0"}`}
        style={{ transitionDuration: holding ? `${DELETE_HOLD_MS}ms` : undefined }}
      />
      <span className="relative">{label}</span>
    </DromapButton>
  );
}


function TrashContent() {
  const { t, displayProjectName, formatDate } = useLanguage();
  const reduceMotion = useReducedMotion();
  const allProjects = useDromapProductStore((state) => state.projects);
  const userMode = useDromapProductStore((state) => state.userMode);
  const trashedProjects = useMemo(
    () => allProjects.filter((project) => project.status === "trashed"),
    [allProjects],
  );
  const activeProjects = useMemo(
    () => allProjects.filter((project) => project.status !== "trashed"),
    [allProjects],
  );
  const restoreProject = useDromapProductStore((state) => state.restoreProject);
  const trashProject = useDromapProductStore((state) => state.trashProject);
  const permanentlyDeleteProject = useDromapProductStore(
    (state) => state.permanentlyDeleteProject,
  );
  const emptyTrash = useDromapProductStore((state) => state.emptyTrash);
  const [projectToDelete, setProjectToDelete] = useState<string | null>(null);
  const [projectToRestore, setProjectToRestore] = useState<string | null>(null);
  const [emptyDialogOpen, setEmptyDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deletionFailed, setDeletionFailed] = useState(false);

  const sortedProjects = useMemo(
    () =>
      [...trashedProjects].sort((a, b) =>
        (b.deletedAt ?? "").localeCompare(a.deletedAt ?? ""),
      ),
    [trashedProjects],
  );

  const selectedProject = sortedProjects.find(
    (project) => project.id === projectToDelete,
  );
  const selectedRestoreProject = sortedProjects.find(
    (project) => project.id === projectToRestore,
  );

  function requestRestore(projectId: string) {
    if (userMode === "guest" && activeProjects.length > 0) {
      setProjectToRestore(projectId);
      return;
    }
    restoreProject(projectId);
  }

  async function confirmDeletion(projectId?: string) {
    setDeleting(true);
    setDeletionFailed(false);
    setProjectToDelete(null);
    setEmptyDialogOpen(false);
    try {
      const succeeded = projectId ? await permanentlyDeleteProject(projectId) : await emptyTrash();
      setDeletionFailed(!succeeded);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <DromapProductShell
      title={t("Corbeille")}
      description={DROMAP_BETA ? t("Les cartes supprimées dans la version de test restent restaurables une heure. Les anciennes suppressions conservent leur échéance.") : t("Les projets restent restaurables pendant {0} jours.", DROMAP_TRASH_RETENTION_DAYS)}
      actions={
        sortedProjects.length > 0 ? (
          <DromapButton variant="danger" disabled={deleting} onClick={() => setEmptyDialogOpen(true)}>
            {t("Vider la corbeille")}
          </DromapButton>
        ) : null
      }
    >
      {deleting ? <p role="status" className="mb-3 text-sm text-slate-600">{t("Suppression en cours…")}</p> : null}
      {deletionFailed ? (
        <p role="alert" className="mb-3 text-sm text-red-700">
          {t("La suppression de certains projets a échoué. Les projets encore présents peuvent être supprimés à nouveau.")}
        </p>
      ) : null}
      <div className="relative flex flex-col gap-3" aria-busy={deleting}>
        <AnimatePresence initial={false} mode="popLayout">
          {sortedProjects.map((project) => {
            const remainingDays = getDromapTrashRemainingDays(project);
            const deletionAt = getDromapTrashDeletionAt(project);
            return (
              <motion.article
                key={project.id}
                layout={reduceMotion ? false : "position"}
                exit={reduceMotion ? undefined : { opacity: 0 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="min-w-0">
                  <h2 className="truncate font-black text-slate-950">
                    {displayProjectName(project.name)}
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    {t("Supprimé le")} {formatDate(project.deletedAt ?? project.updatedAt)}
                  </p>
                  <p className="mt-1 text-xs font-semibold text-amber-700">
                    {t("Suppression définitive dans")} {remainingDays} jour
                    {remainingDays > 1 ? "s" : ""}
                    {deletionAt ? t(" · le {0}", formatDate(deletionAt)) : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <DromapButton disabled={deleting} onClick={() => requestRestore(project.id)}>
                    {t("Restaurer")}
                  </DromapButton>
                  <DromapButton
                    variant="danger"
                    disabled={deleting}
                    onClick={() => setProjectToDelete(project.id)}
                  >
                    {t("Supprimer définitivement")}
                  </DromapButton>
                </div>
              </motion.article>
            );
          })}
          {sortedProjects.length === 0 ? (
            <motion.div
              key="empty"
              initial={reduceMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.2 }}
            >
              <DromapEmptyState
                title={t("La corbeille est vide")}
                description={DROMAP_BETA ? t("Les cartes supprimées depuis la version de test sont conservées une heure.") : t("Les projets supprimés apparaîtront ici pendant dix jours avant leur suppression définitive.")}
              />
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      <DromapDialog
        open={selectedRestoreProject !== undefined}
        title={t("Un projet invité est déjà actif")}
        description={t("Le mode invité ne peut conserver qu’un seul projet actif à la fois.")}
        onClose={() => setProjectToRestore(null)}
        footer={
          <>
            <DromapButton onClick={() => setProjectToRestore(null)}>
              {t("Annuler")}
            </DromapButton>
            <DromapButton
              variant="danger"
              onClick={() => {
                for (const activeProject of activeProjects) {
                  trashProject(activeProject.id);
                }
                if (projectToRestore) restoreProject(projectToRestore);
                setProjectToRestore(null);
              }}
            >
              {t("Remplacer le projet actif")}
            </DromapButton>
            <DromapButton
              variant="primary"
              onClick={() => {
                setProjectToRestore(null);
                window.location.href = "/signup?returnTo=%2Ftrash";
              }}
            >
              {t("Créer un compte")}
            </DromapButton>
          </>
        }
      >
        <p className="text-sm leading-6 text-slate-700">
          {t("Restaurer")} <strong>{selectedRestoreProject?.name}</strong> {t("peut soit déplacer le projet actif vers la corbeille, soit créer un compte pour conserver les deux projets avec sauvegarde en ligne.")}
        </p>
      </DromapDialog>

      <DromapDialog
        open={selectedProject !== undefined}
        title={t("Supprimer définitivement ce projet ?")}
        description={t("Cette action est irréversible. Le projet et toutes ses données seront supprimés.")}
        onClose={() => setProjectToDelete(null)}
        footer={
          <>
            <DromapButton onClick={() => setProjectToDelete(null)}>
              {t("Annuler")}
            </DromapButton>
            <HoldToDeleteButton
              key={selectedProject?.id}
              label={t("Maintenir pour supprimer")}
              onConfirm={() => {
                if (selectedProject) void confirmDeletion(selectedProject.id);
              }}
            />
          </>
        }
      >
        <p className="text-sm text-slate-700">
          {t("Projet concerné :")} <strong>{selectedProject?.name}</strong>
        </p>
        <p className="mt-2 text-sm text-slate-600">
          {t("Maintenez le bouton enfoncé 1,5 seconde, puis relâchez. Au clavier, utilisez Espace ou Entrée.")}
        </p>
      </DromapDialog>

      <DromapDialog
        open={emptyDialogOpen}
        title={t("Vider toute la corbeille ?")}
        description={t("Tous les projets présents dans la corbeille seront supprimés définitivement.")}
        onClose={() => setEmptyDialogOpen(false)}
        footer={
          <>
            <DromapButton onClick={() => setEmptyDialogOpen(false)}>
              {t("Annuler")}
            </DromapButton>
            <HoldToDeleteButton
              label={t("Maintenir pour vider")}
              onConfirm={() => void confirmDeletion()}
            />
          </>
        }
      >
        <p className="text-sm text-slate-700">
          {sortedProjects.length} projet{sortedProjects.length > 1 ? "s" : ""} sera
          {sortedProjects.length > 1 ? "ont" : ""} {t("supprimé")}
          {sortedProjects.length > 1 ? "s" : ""}.
        </p>
        <p className="mt-2 text-sm text-slate-600">
          {t("Maintenez le bouton enfoncé 1,5 seconde, puis relâchez. Au clavier, utilisez Espace ou Entrée.")}
        </p>
      </DromapDialog>
    </DromapProductShell>
  );
}

export function DromapTrashClient() {
  return (
    <DromapProductBootstrap>
      <TrashContent />
    </DromapProductBootstrap>
  );
}
