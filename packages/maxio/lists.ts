/**
 * Maxio reads a list in a filter as comma-separated text, such as `filter[ids]=1,2,3`, as its docs
 * say. Its OpenAPI document declares these filters `deepObject`, for which `apps` sends JSON text,
 * or from 0.0.1-beta.168 repeated `filter[ids][]` keys. Maxio could ignore either and return
 * everything, so filters are rewritten before a request is sent.
 */
export const commaLists =
  (fetch: typeof globalThis.fetch): typeof globalThis.fetch =>
  (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const lists = new Map<string, string[]>();
    const fields: (() => string)[] = [];
    for (const field of url.search.slice(1).split("&")) {
      const [[name, value] = ["", ""]] = new URLSearchParams(field);
      const held = heldValues(name, value);
      if (held.length === 1 && held[0]?.[0] === name && !name.endsWith("[]")) {
        fields.push(() => field);
        continue;
      }
      for (const [key, item] of held) {
        const list = key.replace(/\[\]$/, "");
        const known = lists.get(list);
        if (known !== undefined) {
          known.push(item);
          continue;
        }
        const items = [item];
        lists.set(list, items);
        fields.push(() => `${encodeURIComponent(list)}=${items.map(encodeURIComponent).join(",")}`);
      }
    }
    const search = fields.map((text) => text()).join("&");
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
