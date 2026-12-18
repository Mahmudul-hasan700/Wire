import { NextRequest, NextResponse } from "next/server";
import { localOnly } from "@/lib/server/local-mode";
import { getMocks, matchPath } from "@/lib/server/mock-store";

export const dynamic = "force-dynamic";

async function handle(
  req: NextRequest,
  ctx: { params: Promise<{ path: string[] }> },
) {
  const off = localOnly();
  if (off) return off;
  const { path } = await ctx.params;
  const requestPath = "/" + path.join("/");
  const rule = getMocks().find(
    (r) =>
      r.enabled &&
      (r.method === "ANY" || r.method === req.method) &&
      matchPath(r.path, requestPath),
  );
  if (!rule) {
    return NextResponse.json(
      { error: `No mock rule matches ${req.method} ${requestPath}` },
      { status: 404 },
    );
  }
  if (rule.delayMs > 0)
    await new Promise((r) => setTimeout(r, Math.min(rule.delayMs, 10000)));
  const headers = new Headers();
  rule.headers
    .filter((h) => h.enabled && h.key.trim())
    .forEach((h) => headers.set(h.key, h.value));
  const noBody =
    rule.status === 204 || rule.status === 304 || req.method === "HEAD";
  return new NextResponse(noBody ? null : rule.body, {
    status: rule.status,
    headers,
  });
}

export {
  handle as GET,
  handle as POST,
  handle as PUT,
  handle as PATCH,
  handle as DELETE,
  handle as OPTIONS,
  handle as HEAD,
};
