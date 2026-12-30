import type { OpenapiToolNamesOptions } from "apps/openapi";

export const options = {
  source: { url: "https://api.baserow.io/api/schema.json" },
  allowedOrigin: "https://api.baserow.io",
  baseUrl: "https://api.baserow.io",
  // Baserow accepts only `Authorization: Token <key>`. Its spec says http/bearer, which would add "Bearer " in front.
  securitySchemes: { "Database token": { type: "apiKey", in: "header", name: "Authorization" } },
  fallbackSecurity: [{ "Database token": [] }],
  methods: { apiKey: [{ scheme: "Database token", field: "token", part: "value", prefix: "Token " }] },
  oauth: [],
} satisfies OpenapiToolNamesOptions;
