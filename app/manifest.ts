import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "LowVolt Studio",
    short_name: "LowVolt Studio",
    description: "Design, coordinate, and issue field-ready low-voltage blueprints.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#061628",
    theme_color: "#0677f9",
    orientation: "any",
    categories: ["business", "productivity", "utilities"],
    icons: [
      { src: "/app-icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app-icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app-icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
