import { DROMAP_BETA } from "@/lib/dromap/release-mode";
import { Suspense } from "react";
import { DromapPageSkeleton } from "@/components/dromap-ui/page-skeleton";
import { DromapBetaPricing, DromapPricingClient } from "@/components/dromap-product/pricing-client";
import { pricingMetadata } from "@/lib/dromap/seo";

export const metadata = pricingMetadata("fr");

export default function PricingPage() {
  if (DROMAP_BETA) return <DromapBetaPricing />;
  return (
    <Suspense
      fallback={<DromapPageSkeleton />}
    >
      <DromapPricingClient />
    </Suspense>
  );
}
