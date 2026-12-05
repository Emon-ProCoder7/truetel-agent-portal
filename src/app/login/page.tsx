import { Suspense } from "react";
import { LoginForm } from "@/components/login-form";

export default function LoginPage() {
  return (
    <main className="grid min-h-dvh place-items-center px-5">
      <div className="w-full max-w-[380px]">
        <div className="mb-8 flex items-baseline gap-2">
          <span className="text-[20px] font-semibold tracking-[-0.01em]">Truetel</span>
          <span className="label">Agent ops</span>
        </div>
        <h1 className="text-[22px] leading-tight font-semibold">Sign in</h1>
        <p className="text-ink-2 mt-1.5 text-[14px]">We&apos;ll email you a link. Only people on the team list can get in.</p>
        <Suspense fallback={null}>
          <LoginForm />
        </Suspense>
      </div>
    </main>
  );
}
