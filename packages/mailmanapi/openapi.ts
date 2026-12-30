import type { OpenapiToolNamesOptions } from "apps/openapi";

// API keys are sent as Authorization: Bearer <key>.
export const options = {
  source: { url: "https://mailmanapi.com/openapi.json" },
  allowedOrigin: "https://mailmanapi.com",
  securitySchemes: { bearerAuth: { type: "http", scheme: "bearer" } },
  methods: { apiKey: [{ scheme: "bearerAuth", field: "token", part: "value", prefix: "" }] },
  oauth: [],
} satisfies OpenapiToolNamesOptions;
