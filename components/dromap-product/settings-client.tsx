"use client";

import { useLanguage } from "./language-provider";
import { useEffect, useMemo, useState } from "react";
import styles from "./settings-controls.module.css";

import { DromapProductBootstrap } from "./product-bootstrap";
import { DromapProductShell } from "./product-shell";
import { DromapButton } from "@/components/dromap-ui/button";
import { getMarkerSymbolHtml } from "@/editor/marker-symbol";
import { NatoFillOpacity, NatoMarkerOptions } from "@/editor/nato-marker-options";
import {
  DEFAULT_NATO_SYMBOL_STROKE_WIDTH,
  getNatoPlacementStyle,
  MIN_NATO_SYMBOL_STROKE_WIDTH,
  normalizeNatoMarkerDefaults,
  type NatoMarkerDefaults,
} from "@/lib/dromap/nato-marker-style";
import {
  resolveDromapPreferences,
  type DromapCreditsPlacement,
  type DromapDashboardViewPreference,
  type DromapProjectSortPreference,
  type DromapQuickStartBasemapPreference,
  type DromapScaleUnitsPreference,
} from "@/lib/dromap/preferences";
import { useDromapProductStore } from "@/stores/dromap-product";
import { OPEN_PRIVACY_SETTINGS_EVENT } from "@/lib/dromap/privacy-settings";

const TOUR_STORAGE_KEY = "dromap-p1-editor-tour-completed-v1";
const TOUR_AUTO_PRESENTED_KEY = "dromap-p1-editor-tour-auto-presented-v1";
const NATO_INFANTRY_EXAMPLE = "nato-130310000012110000000000000000";

type ToggleProps = {
  checked: boolean;
  onChange: () => void;
  label: string;
};

function Toggle({ checked, onChange, label }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative mt-0.5 h-7 w-12 shrink-0 rounded-full ${checked ? "bg-slate-700" : "bg-slate-300"}`}
    >
      <span
        aria-hidden="true"
        className={`absolute top-1 left-1 h-5 w-5 rounded-full bg-white shadow-sm motion-safe:transition-transform ${checked ? "translate-x-5" : ""}`}
      />
    </button>
  );
}

function SectionHeader({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div>
      <h2 className="text-lg font-black tracking-tight text-slate-950">{title}</h2>
      <p className="mt-1 text-sm leading-6 text-slate-600">{description}</p>
    </div>
  );
}

function ChoiceCard({
  selected,
  title,
  description,
  onClick,
}: {
  selected: boolean;
  title: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`rounded-2xl border p-4 text-left ${
        selected
          ? "border-slate-600 bg-slate-100"
          : "border-slate-200 bg-white hover:border-slate-400 hover:bg-slate-50"
      }`}
    >
      <div className="font-black text-slate-950">{title}</div>
      <div className="mt-1 text-xs leading-5 text-slate-600">{description}</div>
    </button>
  );
}

function SettingsContent() {
  const { language, preference, setPreference, messages: { settings } } = useLanguage();
  const userMode = useDromapProductStore((state) => state.userMode);
  const accountFirstName = useDromapProductStore((state) => state.accountFirstName);
  const accountLastName = useDromapProductStore((state) => state.accountLastName);
  const accountName = useDromapProductStore((state) => state.accountName);
  const accountPreferences = useDromapProductStore((state) => state.accountPreferences);
  const setAccountProfile = useDromapProductStore((state) => state.setAccountProfile);

  const resolved = useMemo(
    () => resolveDromapPreferences(accountPreferences),
    [accountPreferences],
  );

  const [projectSortDraft, setProjectSortDraft] =
    useState<DromapProjectSortPreference>("updated-desc");
  const [dashboardViewDraft, setDashboardViewDraft] =
    useState<DromapDashboardViewPreference>("grid");
  const [guidedProjectSetupDraft, setGuidedProjectSetupDraft] = useState(true);
  const [quickStartBasemapDraft, setQuickStartBasemapDraft] =
    useState<DromapQuickStartBasemapPreference>("openfreemap-liberty");
  const [quickStartCreateLayer1Draft, setQuickStartCreateLayer1Draft] = useState(true);
  const [scaleUnitsDraft, setScaleUnitsDraft] =
    useState<DromapScaleUnitsPreference>("metric");
  const [creditsPlacementDraft, setCreditsPlacementDraft] = useState<DromapCreditsPlacement>("map");
  const [reduceMotionDraft, setReduceMotionDraft] = useState(false);
  const [natoDefaults, setNatoDefaults] = useState<NatoMarkerDefaults>({});
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const infantryStyle = {
    ...getNatoPlacementStyle(NATO_INFANTRY_EXAMPLE),
    ...normalizeNatoMarkerDefaults(natoDefaults),
  };
  const infantryPreview = getMarkerSymbolHtml({
    properties: {
      symbol: { type: "builtin", id: NATO_INFANTRY_EXAMPLE },
      style: infantryStyle,
    },
  });

  useEffect(() => {
    setProjectSortDraft(resolved.projectSort);
    setDashboardViewDraft(resolved.dashboardView);
    setGuidedProjectSetupDraft(!resolved.skipProjectSetup);
    setQuickStartBasemapDraft(resolved.quickStartBasemapId);
    setQuickStartCreateLayer1Draft(resolved.quickStartCreateLayer1);
    setScaleUnitsDraft(resolved.scaleUnits);
    setCreditsPlacementDraft(resolved.creditsPlacement);
    setReduceMotionDraft(resolved.reduceMotion);
  }, [resolved]);

  useEffect(() => {
    setNatoDefaults(normalizeNatoMarkerDefaults(accountPreferences.natoMarkerDefaults));
  }, [accountPreferences.natoMarkerDefaults]);

  function updateNatoDefaults(patch: NatoMarkerDefaults) {
    setNatoDefaults((current) => ({ ...current, ...patch }));
  }

  useEffect(() => {
    if (!message && !error) return;
    const timeoutId = window.setTimeout(() => {
      setMessage(null);
      setError(null);
    }, 5000);
    return () => window.clearTimeout(timeoutId);
  }, [message, error]);

  async function saveSettings() {
    setWorking(true);
    setMessage(null);
    setError(null);

    const nextPreferences: Record<string, unknown> = {
      ...accountPreferences,
      projectSort: projectSortDraft,
      dashboardView: dashboardViewDraft,
      skipProjectSetup: !guidedProjectSetupDraft,
      quickStartBasemapId: quickStartBasemapDraft,
      quickStartCreateLayer1: quickStartCreateLayer1Draft,
      scaleUnits: scaleUnitsDraft,
      creditsPlacement: creditsPlacementDraft,
      reduceMotion: reduceMotionDraft,
      natoMarkerDefaults: normalizeNatoMarkerDefaults(natoDefaults),
    };
    delete nextPreferences.preferredVisualExportFormat;
    delete nextPreferences.preferredVisualExportQuality;

    const fallbackParts = accountName.split(/\s+/).filter(Boolean);
    const firstName = accountFirstName ?? fallbackParts[0] ?? "";
    const lastName = accountLastName ?? fallbackParts.slice(1).join(" ");
    const ok = await setAccountProfile(firstName, lastName, nextPreferences);

    setWorking(false);
    if (ok) setMessage(settings.saved);
    else setError(settings.error);
  }

  function resetEditorTutorial() {
    try {
      window.localStorage.removeItem(TOUR_STORAGE_KEY);
      window.localStorage.removeItem(TOUR_AUTO_PRESENTED_KEY);
      setError(null);
      setMessage(settings.reset);
    } catch {
      setError(settings.resetError);
    }
  }

  const feedbackToast = message || error ? (
    <div
      role={error ? "alert" : "status"}
      aria-live="assertive"
      data-reduce-motion={reduceMotionDraft || undefined}
      className={`${styles.controls} ${styles.toast} fixed left-1/2 top-6 z-[100000] w-[min(92vw,40rem)] -translate-x-1/2 rounded-2xl border px-4 py-3 text-sm font-bold shadow-lg ${
        error
          ? "border-red-300 bg-red-600 text-white"
          : "border-emerald-300 bg-emerald-600 text-white"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <span>{error ?? message}</span>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setMessage(null);
          }}
          className="shrink-0 rounded-lg px-2 py-0.5 text-lg leading-none text-white/90 hover:bg-white/15"
          aria-label={settings.close}
        >
          ×
        </button>
      </div>
    </div>
  ) : null;

  return (
    <>
      {feedbackToast}
      <DromapProductShell
        lang={language}
        title={settings.title}
        description={settings.intro}
      >
        <div className={`${styles.controls} max-w-5xl space-y-6 pb-8`} data-reduce-motion={reduceMotionDraft || undefined}>
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:px-6">
            <div>
              <label htmlFor="settings-language" className="font-black text-slate-950">{settings.language}</label>
              <p className="mt-1 text-sm text-slate-600">{settings.languageIntro}</p>
            </div>
            <select
              id="settings-language"
              value={preference}
              onChange={(event) => {
                const value = event.target.value;
                setPreference(value === "fr" || value === "en" ? value : "auto");
              }}
              className="max-w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
            >
              <option value="auto">{settings.auto}</option>
              <option value="fr" lang="fr">Français</option>
              <option value="en" lang="en">English</option>
            </select>
          </section>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="text-xs font-black uppercase tracking-[0.18em] text-teal-600">
                  {settings.header}
                </div>
                <h2 className="mt-2 text-2xl font-black tracking-tight text-slate-950">
                  {settings.workspace}
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
                  {userMode === "authenticated"
                    ? settings.account
                    : settings.device}
                </p>
              </div>
              <div className="rounded-2xl border border-teal-100 bg-white px-4 py-3 text-xs font-semibold leading-5 text-slate-600 shadow-sm">
                {settings.startup}
              </div>
            </div>
          </div>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <SectionHeader
              title={settings.projects}
              description={settings.projectsIntro}
            />

            <div className="mt-5 grid gap-5 lg:grid-cols-2">
              <div>
                <label className="block text-sm font-semibold text-slate-800" htmlFor="settings-project-sort">
                  {settings.sort}
                </label>
                <select
                  id="settings-project-sort"
                  value={projectSortDraft}
                  onChange={(event) =>
                    setProjectSortDraft(event.target.value as DromapProjectSortPreference)
                  }
                  className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
                >
                  <option value="updated-desc">{settings.updated}</option>
                  <option value="name-asc">{settings.name}</option>
                  <option value="created-desc">{settings.created}</option>
                </select>
              </div>

              <div>
                <div className="text-sm font-semibold text-slate-800">{settings.view}</div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <ChoiceCard
                    selected={dashboardViewDraft === "grid"}
                    title={settings.grid}
                    description={settings.gridIntro}
                    onClick={() => setDashboardViewDraft("grid")}
                  />
                  <ChoiceCard
                    selected={dashboardViewDraft === "list"}
                    title={settings.list}
                    description={settings.listIntro}
                    onClick={() => setDashboardViewDraft("list")}
                  />
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <SectionHeader
              title={settings.newProjects}
              description={settings.newIntro}
            />

            <div className="mt-5 flex items-start justify-between gap-5 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="min-w-0">
                <div className="font-black text-slate-950">{settings.guided}</div>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  {settings.guidedIntro}
                </p>
              </div>
              <Toggle
                checked={guidedProjectSetupDraft}
                onChange={() => setGuidedProjectSetupDraft((value) => !value)}
                label={settings.guidedToggle}
              />
            </div>

            {!guidedProjectSetupDraft ? (
              <div className="mt-4 grid gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 lg:grid-cols-2">
                <div>
                  <label className="block text-sm font-semibold text-slate-800" htmlFor="settings-quick-start-basemap">
                    {settings.basemap}
                  </label>
                  <select
                    id="settings-quick-start-basemap"
                    value={quickStartBasemapDraft}
                    onChange={(event) =>
                      setQuickStartBasemapDraft(
                        event.target.value as DromapQuickStartBasemapPreference,
                      )
                    }
                    className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
                  >
                    <option value="openfreemap-liberty">{settings.classic}</option>
                    <option value="openfreemap-positron">{settings.light}</option>
                    <option value="blank-white">{settings.white}</option>
                  </select>
                </div>

                <div className="flex items-start justify-between gap-4 rounded-xl border border-emerald-200 bg-white p-4">
                  <div>
                    <div className="text-sm font-black text-slate-950">{settings.layer}</div>
                    <p className="mt-1 text-xs leading-5 text-slate-600">
                      {settings.layerIntro}
                    </p>
                  </div>
                  <Toggle
                    checked={quickStartCreateLayer1Draft}
                    onChange={() => setQuickStartCreateLayer1Draft((value) => !value)}
                    label={settings.layerToggle}
                  />
                </div>
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-teal-100 bg-teal-50 px-4 py-3 text-sm leading-6 text-teal-900">
                {settings.guidedActive}
              </div>
            )}
          </section>

          <details className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-sm text-lg font-black tracking-tight text-slate-950 [&::-webkit-details-marker]:hidden">
              <span>{settings.nato}</span>
              <span aria-hidden="true" className="mr-1 size-2.5 shrink-0 rotate-45 border-r-2 border-b-2 border-slate-600 group-open:rotate-225 motion-safe:transition-transform" />
            </summary>
            <p className="mt-1 text-sm leading-6 text-slate-600">
              {settings.natoIntro}
            </p>
            <figure aria-label={settings.preview} className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="grid min-h-36 place-items-center overflow-hidden px-3 py-5">
                <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: infantryPreview }} />
              </div>
            </figure>
            <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div className="col-span-2 flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2 sm:col-span-1">
                <label htmlFor="settings-nato-color">{settings.color}</label>
                <div className="flex items-center gap-2">
                  {natoDefaults.color ? (
                    <button type="button" className="text-xs font-semibold text-teal-700 underline"
                      onClick={() => updateNatoDefaults({ color: undefined })}>
                      {settings.restore}
                    </button>
                  ) : <span className="text-xs text-slate-600">{settings.affiliation}</span>}
                  <input
                    id="settings-nato-color"
                    type="color"
                    value={infantryStyle.color ?? "#2563eb"}
                    onChange={(event) => updateNatoDefaults({ color: event.currentTarget.value })}
                    className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-slate-300 bg-white p-1"
                    aria-label={settings.markerColor}
                  />
                </div>
              </div>
              {([
                { key: "markerSize", label: settings.size, min: 8, max: 120, initial: 50, step: 0.5 },
                { key: "weight", label: settings.weight, min: MIN_NATO_SYMBOL_STROKE_WIDTH, max: 13, initial: DEFAULT_NATO_SYMBOL_STROKE_WIDTH, step: 0.5 },
                { key: "opacity", label: settings.opacity, min: 10, max: 100, initial: 100, step: 5 },
              ] as const).map(({ key, label, min, max, initial, step }) => (
                <label key={key} className="col-span-2 flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2 sm:col-span-1">
                  {label}
                  <input type="number" min={min} max={max} step={step} placeholder={String(initial)}
                    value={natoDefaults[key] === undefined ? "" : key === "opacity" ? Math.round(natoDefaults[key] * 100) : natoDefaults[key]}
                    onChange={(event) => {
                      const number = event.currentTarget.valueAsNumber;
                      updateNatoDefaults({ [key]: Number.isFinite(number) ? number / (key === "opacity" ? 100 : 1) : undefined });
                    }}
                    className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-right"
                  />
                </label>
              ))}
              <label className="col-span-2 flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2">
                <input type="checkbox" checked={natoDefaults.markerFilled !== false}
                  onChange={(event) => updateNatoDefaults({ markerFilled: event.currentTarget.checked })} />
                {settings.fill}
              </label>
              <NatoFillOpacity value={natoDefaults.fillOpacity} onChange={(fillOpacity) => updateNatoDefaults({ fillOpacity })} />
              <NatoMarkerOptions style={natoDefaults} onChange={updateNatoDefaults} />
            </div>
            <button type="button" className="mt-4 text-sm font-semibold text-teal-700 underline"
              onClick={() => setNatoDefaults({})}>{settings.resetNato}</button>
          </details>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <SectionHeader
              title={settings.scale}
              description={settings.scaleIntro}
            />
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <ChoiceCard
                selected={scaleUnitsDraft === "metric"}
                title={settings.metric}
                description={settings.metricIntro}
                onClick={() => setScaleUnitsDraft("metric")}
              />
              <ChoiceCard
                selected={scaleUnitsDraft === "imperial"}
                title={settings.imperial}
                description={settings.imperialIntro}
                onClick={() => setScaleUnitsDraft("imperial")}
              />
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <SectionHeader
              title={settings.credits}
              description={settings.creditsIntro}
            />
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <ChoiceCard
                selected={creditsPlacementDraft === "map"}
                title={settings.onMap}
                description={settings.onMapIntro}
                onClick={() => setCreditsPlacementDraft("map")}
              />
              <ChoiceCard
                selected={creditsPlacementDraft === "frame"}
                title={settings.frame}
                description={settings.frameIntro}
                onClick={() => setCreditsPlacementDraft("frame")}
              />
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <SectionHeader
              title={settings.interface}
              description={settings.interfaceIntro}
            />

            <div className="mt-5 flex items-start justify-between gap-5 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div>
                <div className="font-black text-slate-950">{settings.motion}</div>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  {settings.motionIntro}
                </p>
              </div>
              <Toggle
                checked={reduceMotionDraft}
                onChange={() => setReduceMotionDraft((value) => !value)}
                label={settings.motionToggle}
              />
            </div>

            <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="font-black text-slate-950">{settings.tutorial}</div>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  {settings.tutorialIntro}
                </p>
              </div>
              <DromapButton onClick={resetEditorTutorial}>{settings.resetTutorial}</DromapButton>
            </div>
          </section>

          <section id="confidentialite" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <SectionHeader
              title={settings.privacy}
              description={settings.privacyIntro}
            />
            <div className="mt-4">
              <DromapButton onClick={() => window.dispatchEvent(new Event(OPEN_PRIVACY_SETTINGS_EVENT))}>
                {settings.cookies}
              </DromapButton>
            </div>
          </section>

          <div className="sticky bottom-4 z-20 flex justify-end rounded-2xl border border-slate-200 bg-white p-3 shadow-lg">
            <DromapButton variant="primary" disabled={working} onClick={() => void saveSettings()}>
              {working ? settings.saving : settings.save}
            </DromapButton>
          </div>
        </div>
      </DromapProductShell>
    </>
  );
}

export function DromapSettingsClient() {
  return (
    <DromapProductBootstrap>
      <SettingsContent />
    </DromapProductBootstrap>
  );
}
