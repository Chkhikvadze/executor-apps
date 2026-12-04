import type { OpenapiToolNamesOptions } from "apps/openapi";

export const options = {
  source: { url: "https://groundsocial.dev/openapi.json" },
  allowedOrigin: "https://api.groundsocial.dev",
  securitySchemes: { bearer: { type: "http", scheme: "bearer" } },
  methods: { apiKey: [{ scheme: "bearer", field: "token", part: "value", prefix: "" }] },
  oauth: [],
} satisfies OpenapiToolNamesOptions;
