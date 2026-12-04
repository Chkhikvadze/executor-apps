import type { OpenapiToolNamesOptions } from "apps/openapi";

export const options = {
  source: { url: "https://getyoutubetranscript.com/openapi.json" },
  allowedOrigin: "https://getyoutubetranscript.com",
  securitySchemes: { apiKeyHeader: { type: "apiKey", in: "header", name: "x-api-key" } },
  methods: { apiKey: [{ scheme: "apiKeyHeader", field: "token", part: "value", prefix: "" }] },
  oauth: [],
  // Email-code sign-up creates a new GetYouTubeTranscript account without a key; it is not a tool
  // for an account that is already connected.
  patches: [
    { op: "remove", path: "/paths/~1signup" },
    { op: "remove", path: "/paths/~1signup~1verify" },
  ],
} satisfies OpenapiToolNamesOptions;
