import { array, decodeJson, json, number, object, query, record, router, string } from "apps";

// Past runtime logs and CDN request records through POST /v1/observability/events, the endpoint
// the Vercel CLI's `vercel logs` reads (packages/cli/src/util/observability/events.ts and
// commands/logs/sources.ts in vercel/vercel). It is not in Vercel's OpenAPI document; the generated
// getRuntimeLogs only follows a live stream.
const api = "https://api.vercel.com";

const sources = {
  runtime: {
    event: "vercel.log",
    queryReason: "executor/logs-runtime",
    fixedFilters: [] as string[],
    select: [
      "projectId", "requestId", "branch", "deploymentId", "domain", "environment", "requestPath",
      "requestMethod", "source", "service", "isSystemLog", "region", "runtime", "level", "message",
      "stream", "traceId", "spanId", "attributes", "truncated",
    ],
  },
  requests: {
    event: "vercel.proxy_response",
    queryReason: "executor/logs-requests",
    // The dashboard's CDN Requests view leaves out background function executions.
    fixedFilters: ['NOT pathType:"background_func"'],
    select: [
      "projectId", "requestId", "deploymentId", "environment", "requestHostname", "requestPath",
      "requestMethod", "httpStatus", "route", "pathType", "cacheResult", "edgeNetworkRegion", "service",
      "clientIpCountry", "clientUserAgent", "wafAction",
    ],
  },
} as const;

const Events = object({
  events: array(record(json())),
  pagination: object({ hasMore: json(), nextCursor: json() }),
});
const Project = object({ id: string(), accountId: string() });

type Fetch = typeof fetch;

const isoTime = (value: string, field: string) => {
  const time = Date.parse(value);
  if (Number.isNaN(time)) throw new Error(`${field} must be an ISO 8601 date-time, such as 2026-12-01T00:00:00Z`);
  return new Date(time).toISOString();
};

export function logsRouter(token: string, fetcher: Fetch, signal: AbortSignal | undefined) {
  const headers = { Authorization: `Bearer ${token}`, Accept: "application/json" };
  return router(
    {
      search: query(
        {
          description:
            "Search a project's past runtime logs (source runtime, the default) or CDN request records (source requests), newest first. " +
            "Returns events, plus nextCursor when more matched: pass it back with the same projectId, source, since, until and filter for the next page. " +
            "filter uses the dashboard's query syntax, combined with AND by default: level:error, environment:production, deploymentId:dpl_..., " +
            'requestPath:*checkout*, message:"timeout", httpStatus >= 500, source:function, region:iad1, requestId:"...". Wildcards with *, NOT and OR are allowed.',
          input: object({
            projectId: string({ minLength: 1, description: "Project ID (prj_...) or name." }),
            teamId: string({
              description: "The team (team_...) or user ID that owns the project. Omit it to read the project's owner from the project.",
            }).optional(),
            source: string({ description: 'runtime (default): function and build logs. requests: CDN request records.' }).optional(),
            since: string({ description: "Start of the window, ISO 8601. Default: one hour before until." }).optional(),
            until: string({ description: "End of the window, ISO 8601. Default: now." }).optional(),
            filter: string({ description: "Query in the dashboard's log search syntax, such as level:error message:\"timeout\"." }).optional(),
            limit: number({ description: "Most events to return, 1 to 1000. Default 100." }).optional(),
            cursor: string({ description: "nextCursor from a previous page of the same query." }).optional(),
          }),
        },
        async (_ctx, input) => {
          const sourceName = input.source ?? "runtime";
          if (sourceName !== "runtime" && sourceName !== "requests") throw new Error('source must be "runtime" or "requests"');
          const source = sources[sourceName];
          const until = input.until === undefined ? new Date().toISOString() : isoTime(input.until, "until");
          const since =
            input.since === undefined ? new Date(Date.parse(until) - 60 * 60 * 1000).toISOString() : isoTime(input.since, "since");
          const limit = Math.min(1000, Math.max(1, Math.floor(input.limit ?? 100)));

          const projectUrl = new URL(`${api}/v9/projects/${encodeURIComponent(input.projectId)}`);
          if (input.teamId !== undefined) projectUrl.searchParams.set("teamId", input.teamId);
          const project = await decodeJson(await fetcher(projectUrl.toString(), { signal, headers }), Project);
          const ownerId = input.teamId ?? project.accountId;

          const clauses = [...source.fixedFilters, ...(input.filter?.trim() ? [input.filter.trim()] : [])];
          const body = {
            event: source.event,
            scope: { ownerId, projectIds: [project.id] },
            timeRange: { start: since, end: until },
            select: source.select,
            order: "desc",
            limit,
            ...(clauses.length > 0 ? { filter: clauses.map((clause) => `(${clause})`).join(" AND ") } : {}),
            ...(input.cursor ? { cursor: input.cursor } : {}),
          };
          const url = new URL(`${api}/v1/observability/events`);
          url.searchParams.set("teamId", ownerId);
          const response = await fetcher(url.toString(), {
            method: "POST",
            signal,
            headers: {
              ...headers,
              "content-type": "application/json",
              "x-vercel-observability-query-reason": source.queryReason,
            },
            body: JSON.stringify(body),
          });
          const result = await decodeJson(response, Events);
          const nextCursor =
            result.pagination.hasMore === true && typeof result.pagination.nextCursor === "string"
              ? result.pagination.nextCursor
              : undefined;
          return { source: sourceName, since, until, events: result.events, ...(nextCursor ? { nextCursor } : {}) };
        },
      ),
    },
    {
      title: "Logs",
      description: "Search past runtime logs and CDN request records of a project.",
    },
  );
}
