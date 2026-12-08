// Web app manifest (/manifest.webmanifest): name, colours and icon when the site is added to a phone's home screen.

import type { MetadataRoute } from "next";
import { SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";

/** Next.js calls this to build /manifest.webmanifest. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${SITE_NAME} · Research collaboration platform`,
    short_name: SITE_NAME,
    description: SITE_DESCRIPTION,
    start_url: "/feed",
    scope: "/",
    display: "standalone",
    background_color: "#f5f4f0",
    theme_color: "#0c1530",
    icons: [
      { src: "/icon.png", sizes: "192x192", type: "image/png" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}
