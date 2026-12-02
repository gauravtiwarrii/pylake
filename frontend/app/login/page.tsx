"use client";

import { SignIn } from "@clerk/nextjs";
import { afterLogin } from "@/components/auth-provider";

export default function SignInPage() {
  return (
    <main className="grid min-h-screen place-items-center px-6">
      <SignIn routing="hash" fallbackRedirectUrl={afterLogin()} />
    </main>
  );
}
