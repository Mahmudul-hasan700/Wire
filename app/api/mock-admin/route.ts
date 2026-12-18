import { NextRequest, NextResponse } from "next/server";
import { guardClient, localOnly } from "@/lib/server/local-mode";
import { getMocks, setMocks } from "@/lib/server/mock-store";
import { sanitizeMocks } from "@/lib/storage-sanitizers";

export const dynamic = "force-dynamic";

export function GET(req: NextRequest) {
  const blocked = localOnly() ?? guardClient(req);
  if (blocked) return blocked;
  return NextResponse.json({ rules: getMocks() });
}

export async function PUT(req: NextRequest) {
  const blocked = localOnly() ?? guardClient(req);
  if (blocked) return blocked;
  try {
    const { rules } = await req.json();
    setMocks(sanitizeMocks(rules));
    return NextResponse.json({ ok: true, count: getMocks().length });
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
}
