import { NextResponse } from "next/server";

/**
 * Local mode: Wire runs on the user's own machine. The proxy may reach
 * localhost / private networks, skips rate limiting, and extra features
 * (mock server, local LLM assist, insecure TLS) are enabled.
 * Never enable this on a publicly reachable deployment.
 */
export function isLocalMode(): boolean {
  return process.env.WIRE_LOCAL_MODE === "1";
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

function hostnameOf(hostHeader: string): string {
  // "[::1]:3000" | "localhost:3000" | "example.com"
  if (hostHeader.startsWith("["))
    return hostHeader.slice(0, hostHeader.indexOf("]") + 1).toLowerCase();
  return hostHeader.split(":")[0].toLowerCase();
}

/**
 * Guards state-changing / sensitive API routes.
 *  - Always requires the custom `x-wire-client` header. A cross-origin page
 *    can't send custom headers without a CORS preflight, which these routes
 *    never grant — so other websites can't drive the proxy from the browser.
 *  - In local mode the Host header must be a loopback name (or listed in
 *    WIRE_ALLOWED_HOSTS), which defeats DNS-rebinding, and Origin (when
 *    present) must match the Host.
 * Returns an error response, or null when the request is allowed.
 */
export function guardClient(req: Request): NextResponse | null {
  if (req.headers.get("x-wire-client") !== "1") {
    return NextResponse.json(
      { error: "Missing client header." },
      { status: 403 },
    );
  }
  if (!isLocalMode()) return null;

  const host = req.headers.get("host") ?? "";
  const allowed = new Set([
    ...LOCAL_HOSTS,
    ...(process.env.WIRE_ALLOWED_HOSTS ?? "")
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
  ]);
  if (!allowed.has(hostnameOf(host))) {
    return NextResponse.json(
      {
        error: `Host "${host}" is not allowed in local mode. Open Wire via localhost, or add the host to WIRE_ALLOWED_HOSTS.`,
      },
      { status: 403 },
    );
  }
  const origin = req.headers.get("origin");
  if (origin) {
    let originHost = "";
    try {
      originHost = new URL(origin).host.toLowerCase();
    } catch {
      /* fallthrough */
    }
    if (originHost !== host.toLowerCase()) {
      return NextResponse.json(
        { error: "Cross-origin request blocked." },
        { status: 403 },
      );
    }
  }
  return null;
}

export function localOnly(): NextResponse | null {
  return isLocalMode()
    ? null
    : NextResponse.json(
        { error: "Only available in local mode (WIRE_LOCAL_MODE=1)." },
        { status: 404 },
      );
}
