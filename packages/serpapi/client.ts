import { ProviderError } from "apps";

export const base = "https://serpapi.com";

export type Fetch = typeof fetch;
export type Params = Record<string, unknown>;

// SerpApi's other outputs (html, csv, ...) are whole pages and files: refused before a credit is spent.
const jsonOutputs = new Set(["json", "json_with_images", "json_with_pixel_position"]);

export const wantsMarkdown = (output: unknown): boolean => {
  if (output === undefined || output === null) return false;
  const value = String(output).toLowerCase();
  if (value === "md") return true;
  if (jsonOutputs.has(value)) return false;
  throw new Error(`SerpApi's "${String(output)}" output is not available here. Leave output unset for JSON, or set it to "md" for Markdown.`);
};

const isJson = (response: Response) => /\bjson\b/i.test(response.headers.get("content-type") ?? "");

const errorMessage = (body: string): string | undefined => {
  try {
    const parsed: unknown = JSON.parse(body);
    const message = typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>).error : undefined;
    return typeof message === "string" && message.trim() !== "" ? message.trim().slice(0, 500) : undefined;
  } catch {
    return undefined;
  }
};

export const readResponse = async (response: Response, markdown: boolean): Promise<unknown> => {
  const body = await response.text();
  if (response.ok) {
    // A search that is still running (async) answers in JSON even when Markdown was asked for.
    if (markdown && !isJson(response)) return body;
    try {
      return JSON.parse(body) as unknown;
    } catch {
      throw new Error(`SerpApi answered HTTP ${response.status} with a body that is not JSON.`);
    }
  }
  const message = errorMessage(body);
  // SerpApi also answers 401 for things a new key does not fix, such as zero_trace on a plan without it.
  if (response.status === 401 && (message === undefined || /api key/i.test(message))) throw new ProviderError({ reason: "unauthorized", status: 401 });
  // 429 is also how SerpApi says the plan has no searches left, which retrying does not fix.
  if (response.status === 429 && (message === undefined || /throttled/i.test(message))) {
    throw new ProviderError({ reason: "rate_limited", status: 429 });
  }
  throw new Error(message === undefined ? `SerpApi request failed with HTTP ${response.status}.` : `SerpApi: ${message} (HTTP ${response.status})`);
};

// A whole number beyond 2^53 lost its last digits when the call's JSON was read.
const exact = (key: string, value: unknown) => {
  if (typeof value === "number" && Number.isInteger(value) && !Number.isSafeInteger(value)) {
    throw new Error(`${key} is too large a number to send exactly. Pass it as a string.`);
  }
  return value;
};

// SerpApi reads most list parameters as values with commas between them, and JSON only where a
// parameter holds objects, as multi_city_json does. Those it splits on | instead, such as
// Google's lr, are passed as text.
const written = (key: string, value: unknown): string | undefined => {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "object") return String(exact(key, value));
  if (Array.isArray(value) && value.every((item) => typeof item !== "object" || item === null)) {
    const items = value.filter((item) => item !== undefined && item !== null);
    return items.length === 0 ? undefined : items.map((item) => String(exact(key, item))).join(",");
  }
  return JSON.stringify(value, (_name, nested: unknown) => exact(key, nested));
};

// SerpApi authenticates with an api_key query parameter. Every call here is a read.
export function client(token: string, fetcher: Fetch, signal: AbortSignal | undefined) {
  return async (path: string, params: Params = {}): Promise<unknown> => {
    const markdown = wantsMarkdown(params.output);
    const url = new URL(`${base}${path}`);
    for (const [key, value] of Object.entries(params)) {
      const text = written(key, value);
      if (text !== undefined) url.searchParams.set(key, text);
    }
    // Set last, so nothing in params can replace the account's key.
    url.searchParams.set("api_key", token);
    return readResponse(await fetcher(url.toString(), { signal }), markdown);
  };
}
