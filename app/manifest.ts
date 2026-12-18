import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Wire — the API client that never fights CORS",
    short_name: "Wire",
    description:
      "A terminal-inspired API client with zero CORS errors, cURL import/export, pre-request & test scripting, and environments — free, no account, runs in your browser.",
    start_url: "/",
    display: "standalone",
    background_color: "#0d0f10",
    theme_color: "#0d0f10",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
