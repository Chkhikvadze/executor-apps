/**
 * Telnyx names every level of a nested filter in brackets, such as `filter[created_at][gte]=...`,
 * and repeats `filter[status][]` for a list. `apps` sends anything below the first level as JSON
 * text, so filters are rewritten before a request is sent. From 0.0.1-beta.168 `apps` sends this
 * form itself, and those fields pass through unchanged.
 */
export const bracketedFilters =
  (fetch: typeof globalThis.fetch): typeof globalThis.fetch =>
  (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const search = url.search
      .slice(1)
      .split("&")
      .map((field) => {
        const [[name, value] = ["", ""]] = new URLSearchParams(field);
        const nested = nestedValue(name, value);
        if (nested === undefined) return field;
        const held = flatten(name, nested);
        // An empty list or object has no fields of its own, so the filter stays as it is.
        if (held.length === 0) return field;
        return held.map((pair) => pair.map(encodeURIComponent).join("=")).join("&");
      })
      .join("&");
    if (search === url.search.slice(1)) return fetch(request);
    url.search = search;
    return fetch(new Request(url, request));
  };

/** Telnyx reads this one as JSON text. */
const jsonText = "filter[metadata]";

/** The list or object that `apps` wrote as JSON text in a filter. */
const nestedValue = (name: string, value: string): object | undefined => {
  if (!/^filters?\[/.test(name) || name === jsonText || !/^[[{]/.test(value)) return undefined;
  try {
    const parsed: unknown = JSON.parse(value);
    // Text that only looks like JSON is rarely spelled exactly as `apps` writes it.
    return typeof parsed === "object" && parsed !== null && JSON.stringify(parsed) === value
      ? parsed
      : undefined;
  } catch {
    return undefined;
  }
};
const flatten = (name: string, value: unknown): [string, string][] => {
  if (Array.isArray(value)) return value.flatMap((item) => flatten(`${name}[]`, item));
  if (typeof value === "object" && value !== null)
    return Object.entries(value).flatMap(([key, item]) => flatten(`${name}[${key}]`, item));
  return [[name, value === null ? "" : String(value)]];
};
