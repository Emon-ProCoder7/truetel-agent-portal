import { NextResponse } from "next/server";
import { bridgeAuthorized } from "@/lib/bridge-auth";
import { DEMO } from "@/lib/supabase/config";
import { adminClient } from "@/lib/supabase/server";

// Approved requests waiting to be picked up on the engineer's PC.
export async function GET(req: Request) {
  if (DEMO) return NextResponse.json({ ok: false, error: "preview mode" }, { status: 400 });
  if (!bridgeAuthorized(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const { data, error } = await adminClient()
    .from("requests")
    .select("id,title,details,client,urgency,status,requested_name,agent,created_at")
    .in("status", ["approved", "in_progress"])
    .order("created_at");
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, requests: data });
}
