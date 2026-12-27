import type { MetadataRoute } from "next";

/** Lets people put Bodi on a phone's home screen, or in the dock, and open him without the browser around him. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/dashboard", name: "Bodi", short_name: "Bodi", description: "Bodi sets up your work and keeps you on it.",
    start_url: "/dashboard", scope: "/", display: "standalone", background_color: "#07101E", theme_color: "#0D1420",
    icons: [
      { src: "/icons/bodi-192.png", sizes: "192x192", type: "image/png" }, { src: "/icons/bodi-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/bodi-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "Planner", url: "/planner" }, { name: "Focus", url: "/lockin" }],
  };
}
