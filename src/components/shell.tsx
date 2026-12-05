"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ago } from "@/lib/format";
import { useStore } from "@/lib/store";
import { useNow } from "./use-now";

const NAV = [
  { href: "/", label: "Live" },
  { href: "/agents", label: "Agents" },
  { href: "/requests", label: "Requests" },
];

function Clock() {
  const [t, setT] = useState("");
  useEffect(() => {
    const f = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Melbourne", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
    const tick = () => setT(f.format(new Date()));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <span className="tnum font-mono text-[13px] tracking-[0.08em]" aria-label="Melbourne time">
      {t || "--:--:--"} <span className="text-ink-3">MEL</span>
    </span>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { demo, me, requests, bridge, signOut } = useStore();
  const now = useNow(5_000);
  const pending = requests.filter((r) => r.status === "new").length;
  const online = !!now && !!bridge.last_seen && now - +new Date(bridge.last_seen) < 3 * 60_000;

  return (
    <div className="console-bg min-h-dvh">
      <header className="border-rule-2 bg-void/90 sticky top-0 z-30 border-b">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3 lg:px-8">
          <Link href="/" className="flex items-baseline gap-2.5">
            <span className="text-[16px] font-semibold tracking-[0.02em]">TRUETEL</span>
            <span className="text-ink-3 font-mono text-[11px] tracking-[0.18em]">AGENT OPS</span>
          </Link>

          <nav aria-label="Main" className="order-3 flex w-full gap-1 sm:order-none sm:w-auto">
            {NAV.map((n) => {
              const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex h-8 items-center gap-2 px-3 font-mono text-[12px] tracking-[0.12em] uppercase transition-colors duration-150 ${
                    active ? "text-signal" : "text-ink-2 hover:text-ink"
                  }`}
                >
                  {n.label}
                  {n.href === "/requests" && pending > 0 ? (
                    <span className="bg-wait text-void tnum rounded-[2px] px-1.5 text-[10.5px] leading-[16px] font-medium">{pending}</span>
                  ) : null}
                  {active ? <span className="bg-signal absolute inset-x-3 -bottom-[13px] h-px" aria-hidden /> : null}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-5">
            <div className="hidden items-center gap-2 md:flex" title={`Bridge last seen ${ago(bridge.last_seen, now)}`}>
              <span className={`size-2 ${online ? "bg-live beat" : "bg-stop"}`} aria-hidden />
              <span className={`font-mono text-[11px] tracking-[0.14em] uppercase ${online ? "text-live" : "text-stop"}`}>
                {online ? "Live link" : "Link down"}
              </span>
            </div>
            <Clock />
            {me && !demo ? (
              <button onClick={signOut} className="text-ink-3 hover:text-ink font-mono text-[11px] tracking-[0.12em] uppercase" title={me.email}>
                Sign out
              </button>
            ) : !demo ? (
              <Link href="/login" className="text-ink-3 hover:text-ink font-mono text-[11px] tracking-[0.12em] uppercase">
                Sign in
              </Link>
            ) : null}
          </div>
        </div>
        {demo ? (
          <div className="border-rule-2 text-wait border-t px-5 py-1 text-center font-mono text-[11px] tracking-[0.1em] uppercase lg:px-8">
            Preview mode: sample data. Connect the database to go live.
          </div>
        ) : null}
      </header>
      <main className="mx-auto max-w-[1680px] px-5 py-6 lg:px-8">{children}</main>
    </div>
  );
}
