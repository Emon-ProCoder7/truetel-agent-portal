"use client";

import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";

export function LoginForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(
    params.get("error") ? { ok: false, text: "That link has expired or was already used. Ask for a new one." } : null,
  );

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) });
      const j = (await res.json()) as { ok: boolean; message: string };
      setMsg({ ok: j.ok, text: j.message });
    } catch {
      setMsg({ ok: false, text: "Couldn't reach the server. Check your connection." });
    }
    setBusy(false);
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-3">
      <label htmlFor="email" className="text-ink-2 block text-[12.5px] font-medium">Work email</label>
      <input
        id="email"
        type="email"
        required
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="name@truetel.com.au"
        className="border-rule bg-panel placeholder:text-ink-3 focus:border-signal h-10 w-full rounded-[6px] border px-3 text-[15px] outline-none transition-colors duration-150"
      />
      <button
        type="submit"
        disabled={busy}
        className="bg-signal text-void hover:bg-signal-hover h-10 w-full rounded-[6px] text-[14px] font-medium transition-colors duration-150 disabled:opacity-60"
      >
        {busy ? "Sending…" : "Email me a sign-in link"}
      </button>
      {msg ? <p role="status" className={`text-[13px] ${msg.ok ? "text-ink-2" : "text-stop"}`}>{msg.text}</p> : null}
    </form>
  );
}
