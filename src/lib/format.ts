const TZ = "Australia/Melbourne";

export const clock = (d: Date | string) =>
  new Intl.DateTimeFormat("en-AU", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(d));

export const dayLabel = (d: Date | string) =>
  new Intl.DateTimeFormat("en-AU", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" }).format(new Date(d));

export function ago(d: string | null | undefined, now: number) {
  if (!now) return "";
  if (!d || +new Date(d) <= 0) return "never";
  const s = Math.max(0, Math.round((now - +new Date(d)) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

export const sameMelbourneDay = (a: string, b: Date = new Date()) =>
  new Intl.DateTimeFormat("en-AU", { timeZone: TZ, dateStyle: "short" }).format(new Date(a)) ===
  new Intl.DateTimeFormat("en-AU", { timeZone: TZ, dateStyle: "short" }).format(b);
