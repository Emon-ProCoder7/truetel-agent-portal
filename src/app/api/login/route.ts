import { NextResponse } from "next/server";
import { z } from "zod";
import { DEMO } from "@/lib/supabase/config";
import { adminClient, serverClient } from "@/lib/supabase/server";

const Body = z.object({ email: z.string().trim().toLowerCase().email().max(200) });
const SAME = { ok: true, message: "If that email is on the team list, a sign-in link is on its way." };

export async function POST(req: Request) {
  if (DEMO) return NextResponse.json({ ok: false, message: "Sign-in is off in preview mode." }, { status: 400 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, message: "Enter a valid email address." }, { status: 400 });
  const email = parsed.data.email;

  // Only people on the team list get a link. Same reply either way, so the list can't be probed.
  const { data: member } = await adminClient().from("members").select("email").ilike("email", email).maybeSingle();
  if (!member) return NextResponse.json(SAME);

  const origin = new URL(req.url).origin;
  const supabase = await serverClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${origin}/auth/callback`, shouldCreateUser: true },
  });
  if (error) return NextResponse.json({ ok: false, message: "Couldn't send the link. Try again in a minute." }, { status: 429 });
  return NextResponse.json(SAME);
}
