/**
 * Trigger.dev reads a list in a filter as comma-separated text, such as
 * `filter[status]=QUEUED,EXECUTING`, as its docs describe and its own client sends. Its OpenAPI
 * document declares these filters `deepObject`, for which `apps` sends JSON text, or from
 * 0.0.1-beta.168 repeated `filter[status][]` keys. Trigger.dev could ignore either and return
 * every run, so each list is rewritten here before the request is sent.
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
      const items = listItems(name, value);
      const list = name.replace(/\[\]$/, "");
      const known = lists.get(list);
      if (items === undefined) fields.push(() => field);
      else if (known !== undefined) known.push(...items);
      else {
        lists.set(list, items);
        fields.push(() => `${encodeURIComponent(list)}=${items.map(encodeURIComponent).join(",")}`);
      }
    }
    if (lists.size === 0) return fetch(request);
    url.search = fields.map((text) => text()).join("&");
    return fetch(new Request(url, request));
  };

/** The items a bracketed field holds, when it is a list or one item of a repeated list. */
const listItems = (name: string, value: string): string[] | undefined => {
  if (name.endsWith("[]")) return [value];
  if (!name.endsWith("]") || !value.startsWith("[")) return undefined;
  try {
    const items: unknown = JSON.parse(value);
    return Array.isArray(items) ? items.map(String) : undefined;
  } catch {
    return undefined;
  }
};
