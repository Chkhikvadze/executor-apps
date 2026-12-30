import type { OpenapiToolNamesOptions } from "apps/openapi";

// Only the api.logo.dev JSON operations are exposed. The img.logo.dev image CDN operations take a
// publishable key and return images; no sign-in method here supplies that key, so they are skipped.
export const options = {
  source: { url: "https://www.logo.dev/docs/openapi.json" },
  allowedOrigin: "https://api.logo.dev",
  securitySchemes: { secretKey: { type: "http", scheme: "bearer" } },
  methods: { apiKey: [{ scheme: "secretKey", field: "token", part: "value", prefix: "" }] },
  oauth: [],
} satisfies OpenapiToolNamesOptions;
