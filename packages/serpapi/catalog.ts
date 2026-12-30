// SerpApi's engine catalog, read from its MCP server. The server needs no credentials, so no API
// key is sent here and its host is not among the provider's `hosts`.
import type { Fetch } from "./client.ts";

const endpoint = "https://mcp.serpapi.com/mcp";
const timeoutMs = 10_000;
const freshMs = 60 * 60 * 1000;

export const maxListedOptions = 20;

export class CatalogUnavailable extends Error {
  constructor(what: string) {
    super(`SerpApi's engine catalog could not be read (${what}).`);
    this.name = "CatalogUnavailable";
  }
}

export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

// SerpApi reads engine ids in lower case.
export const engineId = (text: string) => text.trim().toLowerCase();

const withTimeout = (signal: AbortSignal | undefined, ms: number) => {
  if (typeof AbortSignal.timeout !== "function") return signal;
  const timeout = AbortSignal.timeout(ms);
  if (signal === undefined) return timeout;
  return typeof AbortSignal.any === "function" ? AbortSignal.any([signal, timeout]) : signal;
};

// The server may send its JSON-RPC reply plainly or as an event stream.
const reply = (body: string, streamed: boolean): Record<string, unknown> | undefined => {
  const candidates = streamed
    ? body.split(/\r?\n\r?\n/).map((event) =>
        event
          .split(/\r?\n/)
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice("data:".length).replace(/^ /, ""))
          .join("\n"),
      )
    : [body];
  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (isRecord(parsed) && ("result" in parsed || "error" in parsed)) return parsed;
    } catch {
      // Not the reply; an event stream may carry other events.
    }
  }
  return undefined;
};

export const readResource = async (fetcher: Fetch, signal: AbortSignal | undefined, uri: string, timeout = timeoutMs): Promise<Record<string, unknown> | undefined> => {
  let status: number;
  let streamed: boolean;
  let body: string;
  try {
    // The server is stateless: one request, no handshake.
    const response = await fetcher(endpoint, {
      method: "POST",
      signal: withTimeout(signal, timeout),
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "resources/read", params: { uri } }),
    });
    status = response.status;
    streamed = (response.headers.get("content-type") ?? "").toLowerCase().includes("text/event-stream");
    body = await response.text();
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new CatalogUnavailable("its server did not answer");
  }
  if (status < 200 || status > 299) throw new CatalogUnavailable(`its server answered HTTP ${status}`);
  const message = reply(body, streamed);
  if (message === undefined) throw new CatalogUnavailable("its server sent a reply this app cannot read");
  if (isRecord(message.error)) {
    // "Invalid params" and "resource not found" both mean there is no such resource.
    if (message.error.code === -32602 || message.error.code === -32002) return undefined;
    throw new CatalogUnavailable("its server reported an error");
  }
  const contents = isRecord(message.result) ? message.result.contents : undefined;
  const first: unknown = Array.isArray(contents) ? contents[0] : undefined;
  try {
    const document: unknown = isRecord(first) && typeof first.text === "string" ? JSON.parse(first.text) : undefined;
    if (isRecord(document)) return document;
  } catch {
    // Reported below.
  }
  throw new CatalogUnavailable("its server sent a document this app cannot read");
};

// A document of the catalog by its URI, or undefined when the catalog has none there.
export type Read = (uri: string) => Promise<Record<string, unknown> | undefined>;

const indexUri = "serpapi://engines";

const engineIds = (index: Record<string, unknown>) => (Array.isArray(index.engines) ? index.engines.filter((id): id is string => typeof id === "string") : []);

// What listEngines and readEngine need of a document: the index its engine ids, an engine its params.
const usable = (uri: string, document: Record<string, unknown>) => (uri === indexUri ? engineIds(document).length > 0 : isRecord(document.params));

export type Kept = { at: number; document: Record<string, unknown> };
export type Store = { get: (uri: string) => Promise<Kept | undefined>; set: (uri: string, kept: Kept) => Promise<void> };

// Serves a kept document for an hour, and past that while the server cannot be read. "Not listed"
// is never kept: the catalog can gain the engine at any time. Nor is a document the app cannot
// use: kept, it would be served for an hour in place of a good one. The store only saves requests,
// so its own failures are not reported.
export const cached = (store: Store, read: Read, now: () => number = Date.now): Read => async (uri) => {
  const kept = await store.get(uri).catch(() => undefined);
  if (kept !== undefined && now() - kept.at < freshMs) return kept.document;
  let document: Record<string, unknown> | undefined;
  try {
    document = await read(uri);
  } catch (error) {
    if (kept !== undefined && error instanceof CatalogUnavailable) return kept.document;
    throw error;
  }
  if (document === undefined) return undefined;
  if (!usable(uri, document)) return kept?.document ?? document;
  await store.set(uri, { at: now(), document }).catch(() => undefined);
  return document;
};

export const listEngines = async (read: Read, contains?: string) => {
  const index = await read(indexUri);
  const all = index === undefined ? [] : engineIds(index);
  if (all.length === 0) throw new CatalogUnavailable("its server sent no engine ids");
  const needle = contains?.trim().toLowerCase() ?? "";
  const engines = needle === "" ? all : all.filter((name) => name.includes(needle));
  return { count: engines.length, engines };
};

export type EngineDocument = { params: Record<string, unknown>; commonParams: Record<string, unknown> };

export const readEngine = async (read: Read, engine: string): Promise<EngineDocument | undefined> => {
  // Anything else cannot be an engine id, and must not be spliced into a resource URI.
  if (!/^[a-z0-9_]+$/.test(engine)) return undefined;
  const document = await read(`serpapi://engines/${engine}`);
  if (document === undefined) return undefined;
  if (!isRecord(document.params)) throw new CatalogUnavailable("its server sent an engine description this app cannot read");
  return { params: document.params, commonParams: isRecord(document.common_params) ? document.common_params : {} };
};

// Infer a query only from a unique required field or a single optional field, independent of catalog order.
export const mainParameter = (params: Record<string, unknown>): { name: string } | { name: undefined; required: string[]; ambiguous?: boolean } => {
  const all = Object.entries(params).map(([name, spec]) => ({ name, spec: isRecord(spec) ? spec : {} }));
  const group = all.filter(({ spec }) => spec.group === "search_query");
  const required = group.filter(({ spec }) => spec.required === true);
  if (required.length === 1) return { name: required[0].name };
  if (group.length === 1) return { name: group[0].name };
  if (group.length > 1 && required.length === 0) return { name: undefined, required: [], ambiguous: true };
  return { name: undefined, required: all.filter(({ spec }) => spec.required === true).map(({ name }) => name) };
};

// For an engine the engine table does not list. Throws rather than guess a name or drop the query.
export const queryParameter = async (read: Read, engine: string): Promise<string> => {
  const instead = "leave query out and pass the engine's own query parameter in params.";
  let document: EngineDocument | undefined;
  try {
    document = await readEngine(read, engine);
  } catch (error) {
    if (!(error instanceof CatalogUnavailable)) throw error;
    throw new Error(`${error.message} Without it, query cannot be matched to a parameter of ${engine}: ${instead}`);
  }
  if (document === undefined) {
    throw new Error(
      `SerpApi's engine catalog does not list "${engine}", so query cannot be matched to one of its parameters. If the id is right, the engine is newer than the catalog, which is rebuilt weekly: ${instead}`,
    );
  }
  const main = mainParameter(document.params);
  if (main.name !== undefined) return main.name;
  if (main.ambiguous) throw new Error(`The ${engine} engine has no single query parameter: ${instead}`);
  throw new Error(
    main.required.length === 0
      ? `The ${engine} engine takes no query. Leave query out and pass its parameters in params.`
      : `The ${engine} engine has no single query parameter. Leave query out and pass ${main.required.join(", ")} in params.`,
  );
};

type Scalar = string | number | boolean;
const isScalar = (value: unknown): value is Scalar => typeof value === "string" || typeof value === "number" || typeof value === "boolean";

const parameter = (name: string, spec: unknown, everyOption: boolean) => {
  const fields = isRecord(spec) ? spec : {};
  const listed = Array.isArray(fields.options) ? fields.options : [];
  const options: Scalar[] = [];
  const optionLabels: Record<string, string> = {};
  for (const option of everyOption ? listed : listed.slice(0, maxListedOptions)) {
    // An option is a value, or [value, label] when the value needs explaining.
    const [value, label]: unknown[] = Array.isArray(option) ? option : [option];
    if (!isScalar(value)) continue;
    options.push(value);
    if (typeof label === "string" && label !== String(value)) optionLabels[String(value)] = label;
  }
  return {
    name,
    required: fields.required === true,
    ...(typeof fields.group === "string" ? { group: fields.group } : {}),
    ...(typeof fields.type === "string" ? { type: fields.type } : {}),
    ...(typeof fields.description === "string" && fields.description !== "" ? { description: fields.description } : {}),
    ...(options.length === 0 ? {} : { options }),
    ...(listed.length > options.length ? { optionCount: listed.length } : {}),
    ...(Object.keys(optionLabels).length === 0 ? {} : { optionLabels }),
  };
};

const parameters = (group: Record<string, unknown>, only: string | undefined) =>
  Object.entries(group)
    .filter(([name]) => only === undefined || name === only)
    .map(([name, spec]) => parameter(name, spec, only !== undefined));

// `queryKey` is the parameter search sends a query as, or null for none: the engine table's
// answer for an engine it lists, and otherwise what the catalog's rule picks.
export const describeEngine = (engine: string, document: EngineDocument, only?: string, queryKey: string | null = mainParameter(document.params).name ?? null) => {
  const description = {
    engine,
    listed: true,
    queryParameter: queryKey,
    parameters: parameters(document.params, only),
    commonParameters: parameters(document.commonParams, only),
  };
  if (only !== undefined && description.parameters.length + description.commonParameters.length === 0) {
    throw new Error(`The ${engine} engine has no parameter "${only}". Call engines.describe without parameter to list them.`);
  }
  return description;
};
