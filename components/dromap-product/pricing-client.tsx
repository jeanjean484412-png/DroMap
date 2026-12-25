"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { DromapProductBootstrap } from "./product-bootstrap";
import { DromapProductShell } from "./product-shell";
import {
  confirmDromapCheckout,
  createDromapSingleMapCheckout,
  createDromapSubscriptionCheckout,
} from "@/lib/dromap/billing";
import { useDromapProductStore } from "@/stores/dromap-product";
import { resolveDromapPreferences } from "@/lib/dromap/preferences";
import {
  DROMAP_PLAN_DEFINITIONS,
  getDromapAccountPlanLabel,
  type DromapPlanDefinition,
} from "@/lib/dromap/plans";

function formatEuro(value: number) {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
  }).format(value);
}

const priceMotion = {
  enter: (direction: number) => ({ y: direction * 14, opacity: 0 }),
  center: { y: 0, opacity: 1 },
  exit: (direction: number) => ({ y: direction * -14, opacity: 0 }),
};

function SubscriptionPrice({ plan, interval }: {
  plan: DromapPlanDefinition;
  interval: "month" | "year";
}) {
  const systemReduceMotion = useReducedMotion();
  const preferences = useDromapProductStore((state) => state.accountPreferences);
  const reducedMotion = systemReduceMotion || resolveDromapPreferences(preferences).reduceMotion;
  const yearly = interval === "year";
  const price = yearly ? plan.yearlyPriceEur : plan.monthlyPriceEur;
  if (price === null) return null;

  const savings = (plan.monthlyPriceEur ?? 0) * 12 - price;
  const direction = reducedMotion ? 0 : yearly ? 1 : -1;
  return (
    <div aria-live="polite" aria-atomic="true">
      <div className="flex items-baseline gap-2">
        <span className="relative inline-flex text-4xl font-extrabold tracking-tight tabular-nums">
          <AnimatePresence mode="popLayout" initial={false} custom={direction}>
            <motion.span
              key={price}
              custom={direction}
              variants={priceMotion}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: reducedMotion ? 0 : 0.32, ease: "easeOut" }}
            >
              {formatEuro(price)}
            </motion.span>
          </AnimatePresence>
        </span>
        <span className="text-sm font-medium">/ {yearly ? "an" : "mois"}</span>
      </div>
      <p className="mt-1 text-sm font-medium">
        {yearly ? `${formatEuro(savings)} économisés par an` : "Facturation mensuelle"}
      </p>
    </div>
  );
}

function PlanFeatures({ plan, featured = false, columns = false }: {
  plan: DromapPlanDefinition;
  featured?: boolean;
  columns?: boolean;
}) {
  return (
    <ul className={`${columns ? "grid gap-4 @3xl:grid-cols-2" : "space-y-3"} text-sm leading-5 ${featured ? "text-slate-100" : "text-slate-700"}`}>
      {plan.highlights.map((highlight) => (
        <li key={highlight} className="flex gap-2.5">
          <span aria-hidden="true" className={`mt-1.5 size-2 shrink-0 rounded-full ${featured ? "bg-teal-200" : "bg-teal-700"}`} />
          <span>{highlight}</span>
        </li>
      ))}
    </ul>
  );
}

const actionClass = "flex min-h-11 w-full items-center justify-center rounded-xl px-4 py-2 text-center text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500 disabled:cursor-wait disabled:opacity-60";
const primaryAction = `${actionClass} bg-[#123a59] text-white hover:bg-[#0f304a]`;

function PricingContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const userMode = useDromapProductStore((state) => state.userMode);
  const accountPlan = useDromapProductStore((state) => state.accountPlan);
  const singleMapMaxExportProjectIds = useDromapProductStore(
    (state) => state.singleMapMaxExportProjectIds,
  );
  const refreshAccountSession = useDromapProductStore(
    (state) => state.refreshAccountSession,
  );
  const [interval, setInterval] = useState<"month" | "year">(
    searchParams.get("interval") === "year" ? "year" : "month",
  );
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const confirmedSessionRef = useRef<string | null>(null);

  const purchaseIntent = searchParams.get("purchase");
  const planIntent = searchParams.get("plan");
  const projectId = searchParams.get("projectId");
  const repurchaseIntent = searchParams.get("repurchase") === "1";
  const checkoutState = searchParams.get("checkout");
  const sessionId = searchParams.get("session_id");
  const singleMapIntent = purchaseIntent === "single-map";
  const premiumPlan =
    accountPlan === "plus" || accountPlan === "pro" || accountPlan === "tester";
  const singleMapAlreadyPurchased = Boolean(
    projectId && singleMapMaxExportProjectIds.includes(projectId),
  );
  const singleMapAlreadyIncluded =
    premiumPlan || (singleMapAlreadyPurchased && !repurchaseIntent);

  const plansById = useMemo(
    () => new Map(DROMAP_PLAN_DEFINITIONS.map((plan) => [plan.id, plan])),
    [],
  );
  const guestPlan = plansById.get("guest")!;
  const freePlan = plansById.get("free")!;
  const plusPlan = plansById.get("plus")!;
  const proPlan = plansById.get("pro")!;
  const singleMapPlan = plansById.get("single-map")!;

  const pricingReturnPath = useMemo(() => {
    const params = new URLSearchParams();
    if (purchaseIntent) params.set("purchase", purchaseIntent);
    if (planIntent) {
      params.set("plan", planIntent);
      params.set("interval", interval);
    }
    if (projectId) params.set("projectId", projectId);
    if (repurchaseIntent) params.set("repurchase", "1");
    const query = params.toString();
    return query ? `/pricing?${query}` : "/pricing";
  }, [interval, planIntent, projectId, purchaseIntent, repurchaseIntent]);

  useEffect(() => {
    if (checkoutState === "cancelled") {
      setMessage("Paiement annulé. Aucun changement n’a été appliqué.");
    }
  }, [checkoutState]);

  useEffect(() => {
    if (
      checkoutState !== "success" ||
      !sessionId ||
      userMode !== "authenticated" ||
      confirmedSessionRef.current === sessionId
    ) {
      return;
    }
    confirmedSessionRef.current = sessionId;
    setWorkingId("confirm");
    setError(null);
    setMessage("Vérification du paiement…");

    void (async () => {
      const result = await confirmDromapCheckout(sessionId);
      if (!result.ok) {
        setWorkingId(null);
        setMessage(null);
        setError(result.error ?? "Le paiement n’a pas encore pu être confirmé.");
        return;
      }
      await refreshAccountSession();
      setWorkingId(null);
      if (result.data?.kind === "single-map" && projectId) {
        setMessage("Export Max débloqué pour cette carte.");
        router.replace(`/projects/${encodeURIComponent(projectId)}/render`);
        return;
      }
      setMessage("Abonnement activé. Vos nouveaux droits sont disponibles.");
      router.replace(pricingReturnPath, { scroll: false });
    })();
  }, [checkoutState, pricingReturnPath, refreshAccountSession, router, sessionId, userMode, projectId]);

  async function startSubscription(plan: "plus" | "pro") {
    if (userMode !== "authenticated") {
      const returnTo = `/pricing?plan=${plan}&interval=${interval}`;
      router.push(`/signup?returnTo=${encodeURIComponent(returnTo)}`);
      return;
    }
    setWorkingId(`${plan}-${interval}`);
    setError(null);
    setMessage(null);
    const result = await createDromapSubscriptionCheckout(plan, interval);
    if (!result.ok || !result.data?.url) {
      setWorkingId(null);
      setError(result.error ?? "Impossible d’ouvrir le paiement Stripe.");
      return;
    }
    window.location.assign(result.data.url);
  }

  async function startSingleMapPurchase() {
    if (!projectId) {
      setError(null);
      if (userMode !== "authenticated") {
        router.push(
          `/signup?returnTo=${encodeURIComponent("/dashboard?selectFor=single-map")}`,
        );
        return;
      }
      router.push("/dashboard?selectFor=single-map");
      return;
    }
    if (userMode !== "authenticated") {
      const returnTo = `/pricing?purchase=single-map&projectId=${encodeURIComponent(projectId)}${repurchaseIntent ? "&repurchase=1" : ""}`;
      router.push(`/signup?returnTo=${encodeURIComponent(returnTo)}`);
      return;
    }
    if (singleMapAlreadyPurchased && !repurchaseIntent) {
      setMessage("L’Export Max est déjà débloqué pour cette carte.");
      return;
    }
    setWorkingId("single-map");
    setError(null);
    setMessage(null);
    const result = await createDromapSingleMapCheckout(projectId, {
      repurchase: repurchaseIntent,
    });
    if (!result.ok || !result.data?.url) {
      setWorkingId(null);
      setError(result.error ?? "Impossible d’ouvrir le paiement Stripe.");
      return;
    }
    window.location.assign(result.data.url);
  }

  const subscriptions = [plusPlan, proPlan] as const;
  const tiers = [freePlan, ...subscriptions];
  const featuredPlan = planIntent === "pro" ? proPlan : plusPlan;

  function planAction(plan: DromapPlanDefinition) {
    const { id, name } = plan;
    const current = userMode === "authenticated" && accountPlan === id;
    if (current || (id === "single-map" && userMode === "authenticated" && singleMapAlreadyIncluded)) {
      return (
        <span className={`${actionClass} bg-teal-100 text-teal-900`}>
          {current ? "Formule actuelle" : premiumPlan ? "Inclus dans votre formule" : "Déjà débloqué"}
        </span>
      );
    }

    if (id === "free") {
      return userMode === "guest" ? (
        <Link href="/signup" className={primaryAction}>Créer un compte gratuit</Link>
      ) : (
        <span className={`${actionClass} bg-white text-slate-600`}>Inclus avec votre compte</span>
      );
    }

    if (id === "single-map") {
      return (
        <button
          type="button"
          className={primaryAction}
          disabled={workingId !== null}
          onClick={() => void startSingleMapPurchase()}
        >
          {workingId === id ? "Ouverture de Stripe…" : repurchaseIntent
            ? "Racheter cette carte"
            : projectId ? "Acheter cette carte" : "Choisir une carte"}
        </button>
      );
    }

    if (id === "plus" || id === "pro") {
      return (
        <button
          type="button"
          className={plan === featuredPlan
            ? `${actionClass} bg-teal-300 text-[#123a59] hover:bg-teal-200`
            : primaryAction}
          disabled={workingId !== null}
          onClick={() => void startSubscription(id)}
        >
          {workingId === `${id}-${interval}` ? "Ouverture de Stripe…" : `Choisir ${name}`}
        </button>
      );
    }
    return null;
  }

  const comparisonRows = [
    {
      label: "Exports",
      plus: "Formats avancés et haute qualité.",
      pro: "Identiques à Plus.",
    },
    {
      label: "Édition avancée",
      plus: "Marqueurs personnalisés, bibliothèques, légende avancée et export de données.",
      pro: "Toutes les fonctions de Plus.",
    },
    {
      label: "Assistant et données",
      plus: "Assistant IA, import des bâtiments et fonctions premium associées.",
      pro: "Identiques à Plus avec quotas plus élevés.",
    },
    {
      label: "Bibliothèque publique",
      plus: "Publication et téléchargement des cartes publiques.",
      pro: "Publication et téléchargement des cartes publiques.",
    },
    {
      label: "Usage intensif",
      plus: "Adapté à un usage régulier.",
      pro: "Quotas renforcés et priorité sur les fonctions professionnelles futures.",
    },
  ] as const;

  return (
    <DromapProductShell
      title="Formules"
      description="Créez vos cartes gratuitement, choisissez un abonnement ou débloquez Export Max pour une carte."
    >
      <div className="mx-auto max-w-6xl space-y-6">
        {singleMapIntent ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm leading-6 text-emerald-950">
            <strong>Export Max pour cette carte.</strong> Le paiement unique débloque les formats visuels, la qualité maximale, le détail du fond et l’affichage des écritures du fond pour ce projet, sans abonnement.
          </div>
        ) : null}

        {userMode === "authenticated" && accountPlan === "tester" ? (
          <div className="rounded-2xl border border-[#cfe7e3] bg-[#eef9f7] px-5 py-4 text-sm leading-6 text-[#123a59]">
            <strong>Accès de test actif.</strong> Le compte actuel conserve toutes les fonctions tant qu’aucune formule Stripe ne l’a remplacé.
          </div>
        ) : null}

        {message ? (
          <div role="status" className="rounded-[1.5rem] border border-emerald-200 bg-emerald-50 px-5 py-3 text-sm font-semibold text-emerald-900">
            {message}
          </div>
        ) : null}
        {error ? (
          <div role="alert" className="rounded-[1.5rem] border border-rose-200 bg-rose-50 px-5 py-3 text-sm font-semibold text-rose-900">
            {error}
          </div>
        ) : null}

        <section aria-label="Formules DroMap" className="@container">
          <div className="mb-6 flex flex-col items-center gap-5 text-center">
            <h2 className="text-3xl font-extrabold tracking-tight text-[#123a59] sm:text-4xl">
              Choisissez votre formule
            </h2>
            <div role="group" aria-label="Période de facturation"
              className="relative grid w-full max-w-72 grid-cols-2 rounded-2xl bg-[#e3eceb] p-1">
              <span aria-hidden="true"
                className={`absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-xl bg-white shadow-sm transition-transform duration-300 motion-reduce:transition-none ${interval === "year" ? "translate-x-full" : ""}`}
              />
              {(["month", "year"] as const).map((cycle) => (
                <button
                  key={cycle}
                  type="button"
                  aria-pressed={interval === cycle}
                  onClick={() => setInterval(cycle)}
                  className="relative min-h-11 rounded-xl text-sm font-bold text-slate-600 aria-pressed:text-[#123a59] focus-visible:outline-2 focus-visible:outline-teal-700"
                >
                  {cycle === "month" ? "Mensuel" : "Annuel"}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 @3xl:grid-cols-3 @3xl:gap-y-0 @5xl:gap-x-6">
            {tiers.map((plan) => {
              const featured = plan === featuredPlan;
              return (
                <article key={plan.id} className={`rounded-3xl p-1 @3xl:row-span-2 @3xl:grid @3xl:grid-rows-subgrid ${featured
                  ? "bg-[#123a59] text-white shadow-lg shadow-[#123a59]/15"
                  : "bg-[#eaf0ef] text-[#123a59]"}`}>
                  <header className={`rounded-[20px] px-5 py-5 @5xl:px-6 ${featured
                    ? "bg-white/10" : "bg-white shadow-sm"}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-2xl font-extrabold tracking-tight">{plan.name}</h3>
                      {featured && (
                        <span className="rounded-full bg-teal-300 px-3 py-1 text-xs font-bold text-[#123a59]">
                          Recommandé
                        </span>
                      )}
                    </div>
                    <p className={`mt-2 text-sm leading-5 ${featured ? "text-slate-100" : "text-slate-600"}`}>
                      {plan.shortDescription}
                    </p>
                  </header>

                  <div className="px-5 py-6 @5xl:px-6">
                    {plan.id === "free" ? (
                      <div>
                        <p className="text-4xl font-extrabold tracking-tight">{formatEuro(plan.monthlyPriceEur ?? 0)}</p>
                        <p className="mt-1 text-sm font-medium">Sans abonnement</p>
                      </div>
                    ) : (
                      <SubscriptionPrice plan={plan} interval={interval} />
                    )}
                    <div className="mt-5">{planAction(plan)}</div>
                    <div className={`my-6 border-t-2 border-dotted ${featured ? "border-white/30" : "border-slate-300"}`} />
                    <PlanFeatures plan={plan} featured={featured} />
                  </div>
                </article>
              );
            })}
          </div>

          <article className={`mt-5 grid gap-5 rounded-3xl p-1 @3xl:grid-cols-[1fr_2fr] ${singleMapIntent
            ? "bg-teal-100 ring-2 ring-teal-600" : "bg-[#eaf0ef]"}`}>
            <div className="flex flex-col justify-center rounded-[20px] bg-white p-5 text-[#123a59] shadow-sm @5xl:p-6">
              <h3 className="text-xl font-extrabold tracking-tight">{singleMapPlan.name}</h3>
              <p className="mt-2 text-sm leading-5 text-slate-600">{singleMapPlan.shortDescription}</p>
              <p className="my-4 flex items-baseline gap-2">
                <span className="text-3xl font-extrabold">{formatEuro(singleMapPlan.oneTimePriceEur ?? 0)}</span>
                <span className="text-sm font-medium">par carte</span>
              </p>
              {planAction(singleMapPlan)}
            </div>
            <div className="self-center px-5 pb-5 @3xl:py-5 @3xl:pl-0 @5xl:pr-6">
              <PlanFeatures plan={singleMapPlan} columns />
            </div>
          </article>

          {userMode === "guest" && (
            <article className="mt-5 rounded-3xl border border-slate-200 bg-white p-5 @3xl:grid @3xl:grid-cols-[1fr_2fr] @3xl:items-center @3xl:gap-6">
              <div>
                <h3 className="text-xl font-extrabold text-[#123a59]">{guestPlan.name}</h3>
                <p className="mt-2 text-sm text-slate-600">{guestPlan.shortDescription}</p>
                <Link href="/dashboard" className={`${actionClass} mt-4 bg-teal-50 text-teal-900 hover:bg-teal-100`}>
                  Continuer sans compte
                </Link>
              </div>
              <div className="mt-5 @3xl:mt-0"><PlanFeatures plan={guestPlan} /></div>
            </article>
          )}
        </section>

        <p className="text-center text-xs leading-5 text-slate-600">
          Le paiement est sécurisé par Stripe. Vous acceptez les{" "}
          <Link href="/conditions-generales" target="_blank" className="font-bold text-[#123a59] underline">
            conditions générales
          </Link>{" "}
          avant de régler votre commande.
        </p>

        <details className="rounded-2xl border border-slate-200 bg-white p-5">
          <summary className="cursor-pointer font-bold text-[#123a59]">Comparer Plus et Pro</summary>
          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-[36rem] border-collapse bg-white text-sm">
              <thead className="bg-[#fbfcfb]">
                <tr>
                  <th scope="col" className="px-4 py-3 text-left">Fonctionnalités</th>
                  {subscriptions.map((plan) => (
                    <th key={plan.id} scope="col" className="px-4 py-3 text-left">
                      {plan.name} · {formatEuro((interval === "year" ? plan.yearlyPriceEur : plan.monthlyPriceEur) ?? 0)} / {interval === "year" ? "an" : "mois"}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {comparisonRows.map((row) => (
                  <tr key={row.label} className="align-top even:bg-[#fcfdfd]">
                    <th scope="row" className="border-b border-slate-200 px-4 py-4 text-left font-semibold text-slate-900">{row.label}</th>
                    <td className="border-b border-slate-200 px-4 py-4 leading-6 text-slate-600">{row.plus}</td>
                    <td className="border-b border-slate-200 px-4 py-4 leading-6 text-slate-600">{row.pro}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>

        {userMode === "authenticated" && (
          <p className="text-center text-sm text-slate-600">
            Votre formule actuelle est {getDromapAccountPlanLabel(accountPlan)}.
          </p>
        )}
      </div>
    </DromapProductShell>
  );
}

export function DromapPricingClient() {
  return (
    <DromapProductBootstrap>
      <PricingContent />
    </DromapProductBootstrap>
  );
}
