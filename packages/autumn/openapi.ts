import type { OpenapiToolNamesOptions } from "apps/openapi";

export const options = {
  source: { url: "https://useautumn.com/openapi.json" },
  allowedOrigin: "https://api.useautumn.com",
  securitySchemes: { secretKey: { type: "http", scheme: "bearer" } },
  methods: { apiKey: [{ scheme: "secretKey", field: "token", part: "value", prefix: "" }] },
  oauth: [],
} satisfies OpenapiToolNamesOptions;
