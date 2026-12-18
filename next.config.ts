import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

/**
 * Everything Wire needs is served from its own origin (fonts are bundled, no
 * analytics, no CDNs), so the policy can lock down all other origins. In
 * particular `connect-src 'self'` means page code — including anything a
 * script or an imported collection might try — cannot phone home.
 * 'unsafe-inline' for scripts is required by Next's inline bootstrap
 * (nonces would force fully dynamic rendering); dev needs eval + websocket for HMR.
 */
const appCsp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${isDev ? " ws://localhost:* ws://127.0.0.1:*" : ""}`,
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

/** The script sandbox worker: may evaluate code, may not touch the network at all. */
const workerCsp =
  "default-src 'none'; script-src 'unsafe-eval'; connect-src 'none'";

const nextConfig: NextConfig = {
  // The Docker image sets NEXT_OUTPUT=standalone; plain `next start` keeps working otherwise.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  async headers() {
    const baseline = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "no-referrer" },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=()",
      },
    ];
    return [
      {
        source: "/:path((?!script-worker\\.js).*)",
        headers: [
          ...baseline,
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: appCsp },
        ],
      },
      {
        source: "/script-worker.js",
        headers: [
          ...baseline,
          { key: "Content-Security-Policy", value: workerCsp },
          { key: "Cache-Control", value: "no-cache" },
        ],
      },
      {
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
      {
        // The proxy streams arbitrary third-party responses back to the
        // browser — never let those get cached by intermediaries.
        source: "/api/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
    ];
  },
  // Extra dev origins (e.g. a remote dev container): WIRE_ALLOWED_DEV_ORIGINS=host1,host2
  allowedDevOrigins: (process.env.WIRE_ALLOWED_DEV_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
};

export default nextConfig;
