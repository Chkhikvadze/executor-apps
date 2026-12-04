import type { OpenapiToolNamesOptions } from "apps/openapi";

// Microsoft's official Power BI REST API swagger (Swagger 2.0) from the PowerBI-CSharp SDK repo,
// pinned to a commit because the patches below name operations by path. It declares no security
// schemes; every operation takes an Entra ID bearer token.
export const options = {
  source: {
    url: "https://raw.githubusercontent.com/microsoft/PowerBI-CSharp/c7755706ce7216b60ef6363386e677ccb7ab7b21/sdk/swaggers/swagger.json",
  },
  allowedOrigin: "https://api.powerbi.com",
  securitySchemes: { bearer: { type: "http", scheme: "bearer" } },
  fallbackSecurity: [{ bearer: [] }],
  methods: {
    oauth: [{ scheme: "bearer", field: "access_token", part: "value", prefix: "" }],
  },
  oauth: [],
  patches: [
    // The document's top-level `security: []` declares every operation public, overriding fallbackSecurity;
    // the Power BI API needs the bearer token on every call.
    { op: "add", path: "/security", value: [{ bearer: [] }] },
    // The document's top-level `consumes` and these operations' own `consumes` are empty, which drops
    // their JSON request bodies (executeQueries had no `queries` input). The API takes JSON.
    { op: "replace", path: "/consumes", value: ["application/json"] },
    { op: "replace", path: "/paths/~1v1.0~1myorg~1datasets~1{datasetId}~1executeQueries/post/consumes", value: ["application/json"] },
    { op: "replace", path: "/paths/~1v1.0~1myorg~1groups~1{groupId}~1datasets~1{datasetId}~1tables~1{tableName}/put/consumes", value: ["application/json"] },
    { op: "replace", path: "/paths/~1v1.0~1myorg~1groups~1{groupId}~1datasets~1{datasetId}~1tables~1{tableName}~1rows/post/consumes", value: ["application/json"] },
    { op: "replace", path: "/paths/~1v1.0~1myorg~1groups~1{groupId}~1datasets~1{datasetId}~1executeQueries/post/consumes", value: ["application/json"] },
    { op: "replace", path: "/paths/~1v1.0~1myorg~1groups~1{groupId}~1dataflows~1{dataflowId}/patch/consumes", value: ["application/json"] },
    { op: "replace", path: "/paths/~1v1.0~1myorg~1gateways~1{gatewayId}~1datasources~1{datasourceId}/patch/consumes", value: ["application/json"] },
    { op: "replace", path: "/paths/~1v1.0~1myorg~1groups~1{groupId}/patch/consumes", value: ["application/json"] },
    { op: "replace", path: "/paths/~1v1.0~1myorg~1admin~1groups~1{groupId}/patch/consumes", value: ["application/json"] },
  ],
} satisfies OpenapiToolNamesOptions;
