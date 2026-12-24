"use client";

import { SignUp } from "@clerk/nextjs";
import { afterLogin } from "@/components/auth-provider";
import { AuthFallback, AuthFrame, clerkAppearance } from "@/components/site/auth-frame";

export default function SignUpPage() {
  return <AuthFrame><SignUp routing="hash" fallbackRedirectUrl={afterLogin()} appearance={clerkAppearance} fallback={<AuthFallback />} /></AuthFrame>;
}
