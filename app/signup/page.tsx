import { Suspense } from "react";
import { DromapPageSkeleton } from "@/components/dromap-ui/page-skeleton";
import { DromapSignupClient } from "@/components/dromap-product/signup-client";
import { signupMetadata } from "@/lib/dromap/seo";

export const metadata = signupMetadata("fr");

export default function SignupPage() {
  return (
    <Suspense fallback={<DromapPageSkeleton compact />}>
      <DromapSignupClient />
    </Suspense>
  );
}
