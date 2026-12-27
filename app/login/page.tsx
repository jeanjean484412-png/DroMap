import { Suspense } from "react";
import { DromapPageSkeleton } from "@/components/dromap-ui/page-skeleton";
import { DromapLoginClient } from "@/components/dromap-product/login-client";
import { authMetadata } from "@/lib/dromap/seo";

export const metadata = authMetadata("fr", "login");

export default function LoginPage() {
  return (
    <Suspense fallback={<DromapPageSkeleton compact />}>
      <DromapLoginClient />
    </Suspense>
  );
}
