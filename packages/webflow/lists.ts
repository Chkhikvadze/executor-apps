/**
 * Webflow reads a list in a filter by numbered brackets, such as
 * `filter[country][in][0]=US&filter[country][in][1]=CA`, as its docs say and its own client sends.
 * `apps` sends JSON text, or from 0.0.1-beta.168 repeated `filter[country][in][]` keys. Webflow
 * could ignore either and report on everything, so filters are rewritten before a request is sent.
 */
export const numberedLists =
  (fetch: typeof globalThis.fetch): typeof globalThis.fetch =>
  (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const counts = new Map<string, number>();
    const search = url.search
      .slice(1)
      .split("&")
      .flatMap((field) => {
        const [[name, value] = ["", ""]] = new URLSearchParams(field);
        const held = heldValues(name, value);
        if (held.length === 1 && held[0]?.[0] === name && !name.endsWith("[]")) return [field];
        return held.map(([key, item]) => {
          const index = counts.get(key) ?? 0;
          counts.set(key, index + 1);
          const numbered = key.replace(/\[\]$/, `[${index}]`);
          return `${encodeURIComponent(numbered)}=${encodeURIComponent(item)}`;
        });
      })
      .join("&");
    if (search === url.search.slice(1)) return fetch(request);
    url.search = search;
    return fetch(new Request(url, request));
  };

/** A bracketed field's value as the plain values it holds, each with its whole name. */
const heldValues = (name: string, value: string): [string, string][] => {
  if (!name.includes("[") || !/^[[{]/.test(value)) return [[name, value]];
  try {
    return flatten(name, JSON.parse(value));
  } catch {
    return [[name, value]];
  }
};
const flatten = (name: string, value: unknown): [string, string][] => {
  if (Array.isArray(value)) return value.flatMap((item) => flatten(`${name}[]`, item));
  if (typeof value === "object" && value !== null)
    return Object.entries(value).flatMap(([key, item]) => flatten(`${name}[${key}]`, item));
  return [[name, value === null ? "" : String(value)]];
};
