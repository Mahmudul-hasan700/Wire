import { NextRequest, NextResponse } from "next/server";
import { guardClient, localOnly } from "@/lib/server/local-mode";

export const dynamic = "force-dynamic";

/**
 * Optional assistant backed by a local Ollama instance. Disabled unless
 * WIRE_OLLAMA_MODEL is set; talks only to OLLAMA_URL (default 127.0.0.1:11434).
 */
export async function POST(req: NextRequest) {
  const blocked = localOnly() ?? guardClient(req);
  if (blocked) return blocked;
  const model = process.env.WIRE_OLLAMA_MODEL;
  if (!model)
    return NextResponse.json(
      { error: "Set WIRE_OLLAMA_MODEL to enable the local assistant." },
      { status: 404 },
    );

  let input: {
    task?: string;
    method?: string;
    url?: string;
    status?: number | null;
    body?: string;
    errorMessage?: string;
  };
  try {
    input = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const body = String(input.body ?? "").slice(0, 8000);
  const context = `Request: ${input.method} ${input.url}\nStatus: ${input.status}\nResponse body (may be truncated):\n${body}`;
  const prompt =
    input.task === "explain"
      ? `You are an API debugging assistant. Briefly explain what went wrong and how to fix it.\n${context}\n${input.errorMessage ? `Error: ${input.errorMessage}\n` : ""}`
      : `Write test code for an API response. Use ONLY this API: test("name", () => { ... }) and expect(value).toBe/toEqual/toContain/toHaveProperty/toBeGreaterThan..., with response.status, response.json() and response.headers available. Output only JavaScript, no markdown fences, 3-8 meaningful assertions.\n${context}`;

  try {
    const base = process.env.OLLAMA_URL || "http://127.0.0.1:11434";
    const res = await fetch(`${base}/api/generate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model, prompt, stream: false }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) throw new Error(`Ollama responded with HTTP ${res.status}`);
    const data = (await res.json()) as { response?: string };
    const text = (data.response ?? "")
      .replace(/^```(?:javascript|js)?\s*\n?/i, "")
      .replace(/\n?```\s*$/i, "")
      .trim();
    return NextResponse.json({ text });
  } catch (err) {
    return NextResponse.json(
      {
        error: `Could not reach Ollama: ${err instanceof Error ? err.message : "unknown error"}`,
      },
      { status: 502 },
    );
  }
}
