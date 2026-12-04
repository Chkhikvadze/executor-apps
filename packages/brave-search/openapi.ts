import type { OpenapiToolNamesOptions } from "apps/openapi";

// Brave's official OpenAPI 3.1 document for the Search API (search under /res, the read-only
// Admin API under /admin/v1, both on api.search.brave.com).
// The POST forms of web, news, video and LLM Context search, and Answers (chat completions), only
// read; they are queries, not mutations.
const kinds: Record<string, "query" | "mutation"> = {
  search_web_post: "query",
  search_news_post: "query",
  search_videos_post: "query",
  llm_context_post: "query",
  openai_chat_completion: "query",
};

export const options = {
  source: { url: "https://api-dashboard.search.brave.com/openapi.json" },
  allowedOrigin: "https://api.search.brave.com",
  securitySchemes: {
    ApiKeyAuth: { type: "apiKey", in: "header", name: "X-Subscription-Token" },
    AdminKeyBearer: { type: "http", scheme: "bearer" },
    AdminKeyHeader: { type: "apiKey", in: "header", name: "X-Admin-Key" },
  },
  methods: {
    apiKey: [{ scheme: "ApiKeyAuth", field: "token", part: "value", prefix: "" }],
    adminKey: [{ scheme: "AdminKeyBearer", field: "token", part: "value", prefix: "" }],
  },
  oauth: [],
  kinds,
} satisfies OpenapiToolNamesOptions;
