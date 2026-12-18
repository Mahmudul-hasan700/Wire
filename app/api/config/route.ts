import { NextResponse } from "next/server";
import { isLocalMode } from "@/lib/server/local-mode";

export const dynamic = "force-dynamic";

export function GET() {
  const localMode = isLocalMode();
  return NextResponse.json({
    localMode,
    aiEnabled: localMode && !!process.env.WIRE_OLLAMA_MODEL,
  });
}
