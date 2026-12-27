import { fr } from "./i18n/fr";

export type DromapAccountPlan = "free" | "plus" | "pro" | "tester";

export type DromapPublicPlanId = "guest" | "free" | "plus" | "pro" | "single-map";

export type DromapPlanDefinition = {
  id: DromapPublicPlanId;
  name: string;
  shortDescription: string;
  monthlyPriceEur: number | null;
  yearlyPriceEur: number | null;
  oneTimePriceEur: number | null;
  highlights: string[];
};

export const DROMAP_PLAN_DEFINITIONS: readonly DromapPlanDefinition[] = [
  {
    id: "guest",
    ...fr.plans["guest"],
    monthlyPriceEur: 0,
    yearlyPriceEur: null,
    oneTimePriceEur: null,
  },
  {
    id: "free",
    ...fr.plans["free"],
    monthlyPriceEur: 0,
    yearlyPriceEur: null,
    oneTimePriceEur: null,
  },
  {
    id: "plus",
    ...fr.plans["plus"],
    monthlyPriceEur: 7,
    yearlyPriceEur: 75,
    oneTimePriceEur: null,
  },
  {
    id: "pro",
    ...fr.plans["pro"],
    monthlyPriceEur: 13,
    yearlyPriceEur: 140,
    oneTimePriceEur: null,
  },
  {
    id: "single-map",
    ...fr.plans["single-map"],
    monthlyPriceEur: null,
    yearlyPriceEur: null,
    oneTimePriceEur: 3,
  },
] as const;

export const singleMapPrice = DROMAP_PLAN_DEFINITIONS.find((plan) => plan.id === "single-map")!.oneTimePriceEur!;

export function normalizeDromapAccountPlan(value: unknown): DromapAccountPlan {
  return value === "free" || value === "plus" || value === "pro" || value === "tester"
    ? value
    : "tester";
}

export function getDromapAccountPlanLabel(plan: DromapAccountPlan) {
  if (plan === "free") return "Gratuit";
  if (plan === "plus") return "Plus";
  if (plan === "pro") return "Pro";
  return "Accès de test";
}
