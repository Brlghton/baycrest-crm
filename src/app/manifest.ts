import type { MetadataRoute } from "next";

/** Lets the CRM be added to a phone's home screen and open full screen like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Baycrest",
    short_name: "Baycrest",
    description: "Baycrest inbound leads and contracts.",
    id: "/outreach",
    start_url: "/inquiries",
    scope: "/",
    display: "standalone",
    background_color: "#f8f8f5",
    theme_color: "#f8f8f5",
    icons: [
      { src: "/app-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/app-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
