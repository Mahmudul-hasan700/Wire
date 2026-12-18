// Defaults to a local address; set NEXT_PUBLIC_SITE_URL only if you deliberately host Wire publicly.
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"
).replace(/\/$/, "");

export const SITE_NAME = "Wire";

export const SITE_DESCRIPTION =
  "A terminal-inspired, local-first API client. Runs on your own machine with no account and no telemetry: send requests, script tests, chain requests, import cURL, Postman and OpenAPI, and keep everything in your browser.";

export const SITE_TAGLINE = "The API client that stays on your machine.";
