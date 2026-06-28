import { getViteConfig } from "astro/config";

// Reuse Astro's Vite resolution so tests import the same module graph as the app.
export default getViteConfig({
  test: {
    environment: "jsdom",
    include: ["tests/unit/**/*.test.ts"],
    globals: true,
  },
});
