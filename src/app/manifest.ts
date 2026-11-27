import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Second Brain",
    short_name: "Brain",
    description: "Private personal knowledge base",
    start_url: "/",
    display: "standalone",
    background_color: "#fbfbfa",
    theme_color: "#2f5bd3",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
