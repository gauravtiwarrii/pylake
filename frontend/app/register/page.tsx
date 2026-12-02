"use client";

import { SignUp } from "@clerk/nextjs";
import { afterLogin } from "@/components/auth-provider";

export default function SignUpPage() {
  return (
    <main className="grid min-h-screen place-items-center px-6">
      <SignUp routing="hash" fallbackRedirectUrl={afterLogin()} />
    </main>
  );
}
