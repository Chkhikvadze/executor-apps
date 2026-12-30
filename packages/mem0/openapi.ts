import type { OpenapiToolNamesOptions } from "apps/openapi";

// Mem0 reads `metadata` as one JSON string, as its description says, but its document declares the
// parameter `deepObject`, which is sent as `metadata[key]=value`. Declaring JSON content sends the
// string. Patches cannot edit array items, so both parameter lists are replaced whole.
const query = (name: string, schema: object, description: string) => ({ name, in: "query", schema, description });
const metadata = {
  name: "metadata",
  in: "query",
  content: { "application/json": { schema: { type: "object" } } },
  description: "Filter memories by metadata (JSON string).",
};
const listParameters = [
  query("user_id", { type: "string" }, "Filter memories by user ID."),
  query("agent_id", { type: "string" }, "Filter memories by agent ID."),
  query("app_id", { type: "string" }, "Filter memories by app ID."),
  query("run_id", { type: "string" }, "Filter memories by run ID."),
  metadata,
  query("categories", { type: "array", items: { type: "string" } }, "Filter memories by categories."),
  query("org_id", { type: "string" }, "Filter memories by organization ID."),
  query("project_id", { type: "string" }, "Filter memories by project ID."),
  query("fields", { type: "array", items: { type: "string" } }, "Filter memories by fields."),
  query("keywords", { type: "string" }, "Filter memories by keywords."),
  query("page", { type: "integer" }, "Page number for pagination. Default: 1."),
  query("page_size", { type: "integer" }, "Number of items per page. Default: 100."),
  query("limit", { type: "integer", maximum: 200 }, "Maximum number of memories to return. Maximum accepted value: 200. Ignored when both `page` and `page_size` are supplied."),
  query("start_date", { type: "string" }, "Filter memories by start date."),
  query("end_date", { type: "string" }, "Filter memories by end date."),
];
const deleteParameters = [
  query("user_id", { type: "string" }, "Filter by user ID. Pass `*` to delete memories for all users."),
  query("agent_id", { type: "string" }, "Filter by agent ID. Pass `*` to delete memories for all agents."),
  query("app_id", { type: "string" }, "Filter by app ID. Pass `*` to delete memories for all apps."),
  query("run_id", { type: "string" }, "Filter by run ID. Pass `*` to delete memories for all runs."),
  metadata,
  query("org_id", { type: "string" }, "Filter memories by organization ID."),
  query("project_id", { type: "string" }, "Filter memories by project ID."),
];
const patches = [
  { op: "replace", path: "/paths/~1v1~1memories~1/get/parameters", value: listParameters },
  { op: "replace", path: "/paths/~1v1~1memories~1/delete/parameters", value: deleteParameters },
] as unknown as NonNullable<OpenapiToolNamesOptions["patches"]>;

// Mem0 expects `Authorization: Token <api key>`, so the scheme is rebound with a "Token " prefix.
export const options = {
  source: { url: "https://docs.mem0.ai/openapi.json" },
  allowedOrigin: "https://api.mem0.ai",
  securitySchemes: {
    ApiKeyAuth: { type: "apiKey", in: "header", name: "Authorization" },
    // The V3 operations reference `tokenAuth`, which the vendor spec never declares in components.securitySchemes.
    tokenAuth: { type: "apiKey", in: "header", name: "Authorization" },
  },
  methods: {
    apiKey: [
      { scheme: "ApiKeyAuth", field: "token", part: "value", prefix: "Token " },
      { scheme: "tokenAuth", field: "token", part: "value", prefix: "Token " },
    ],
  },
  oauth: [],
  patches,
} satisfies OpenapiToolNamesOptions;
