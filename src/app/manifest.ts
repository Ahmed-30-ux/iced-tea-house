import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Iced Tea House",
    short_name: "IcedTea",
    description: "Iced Tea House business dashboard and POS",
    start_url: "/offline.html",
    display: "standalone",
    background_color: "#f7f8fa",
    theme_color: "#b45309",
    icons: [
      { src: "/file.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
  };
}
