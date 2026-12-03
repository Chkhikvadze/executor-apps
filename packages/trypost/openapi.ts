import type { OpenapiToolNamesOptions } from "apps/openapi";

// Workspace API keys are sent as Authorization: Bearer <key>.
export const options = {
  source: { url: "https://docs.trypost.it/openapi.json" },
  allowedOrigin: "https://app.trypost.it",
  securitySchemes: { bearerAuth: { type: "http", scheme: "bearer" } },
  methods: { apiKey: [{ scheme: "bearerAuth", field: "token", part: "value", prefix: "" }] },
  oauth: [],
} satisfies OpenapiToolNamesOptions;
