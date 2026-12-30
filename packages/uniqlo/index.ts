import { array, defineApp, number, object, query, router, string } from "apps";
import { icons } from "./icon.js";

// Store ID to the language its shop uses. Belgium has one shop in two languages, so it has two IDs.
const STORES: Record<string, string> = {
  uk: "en", fr: "fr", de: "de", es: "es", it: "it", nl: "nl", "be-fr": "fr", "be-nl": "nl",
  se: "sv", dk: "da", "eu-ie": "en", "eu-at": "en", "eu-pl": "en", "eu-pt": "en", "eu-fi": "en",
  "eu-lu": "en", "eu-cz": "en", "eu-hu": "en", "eu-gr": "en", "eu-ro": "en", "eu-sk": "en",
  "eu-si": "en", "eu-hr": "en", "eu-bg": "en", "eu-ee": "en", "eu-lv": "en", "eu-lt": "en",
};
const STORE_IDS = Object.keys(STORES);
const GROUPS = ["00", "01"];

// UNIQLO's edge drops requests that carry no browser User-Agent.
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

interface Variant {
  group: string;
  color: string;
  size: string;
  l2Id: string;
  base?: number;
  promo?: number;
  currency?: string;
  status?: string;
  quantity?: number;
}

const storePath = (store: string) => store.replace(/^be-(fr|nl)$/, "be");
// The shop's client ID names the country: uq.gb.web-spa for uk, uq.pl.web-spa for eu-pl.
const clientId = (store: string) => {
  const path = storePath(store);
  return `uq.${path === "uk" ? "gb" : path.replace(/^eu-/, "")}.web-spa`;
};

const checkStore = (input: string) => {
  const store = input.trim().toLowerCase();
  if (!Object.hasOwn(STORES, store)) throw new Error(`Unknown store "${input}". Use one of: ${STORE_IDS.join(", ")}.`);
  return store;
};

const checkCode = (input: string) => {
  const code = input.trim().toUpperCase().replace(/-000$/, "");
  if (!/^[A-Z]?\d{6}$/.test(code)) throw new Error(`Product code "${input}" should look like E465185.`);
  return code;
};

const storeHelp = `Store ID: ${STORE_IDS.join(", ")}. be-fr and be-nl are the Belgian shop in French or Dutch.`;

const VariantSchema = object({
  group: string({ description: "Price group, 00 or 01" }),
  color: string({ description: "Colour code, such as 09" }),
  size: string({ description: "Size code, such as 004 (M) or 005 (L)" }),
  l2Id: string(),
  base: number().optional(),
  promo: number({ description: "Promotional price; absent when there is none" }).optional(),
  currency: string().optional(),
  status: string({ description: "IN_STOCK, LOW_STOCK or STOCK_OUT" }).optional(),
  quantity: number({ description: "Online stock; UNIQLO caps it at 11" }).optional(),
});

// The public API answers without an account, so the app declares none.
export default defineApp({ user: { accounts: {} }, icons }, async ({ fetch, signal }) => {
  // One price group of one product in one store; null when the product has no such group.
  const fetchGroup = async (store: string, code: string, group: string): Promise<Variant[] | null> => {
    const url =
      `https://www.uniqlo.com/${storePath(store)}/api/commerce/v5/${STORES[store]}` +
      `/products/${code}-000/price-groups/${group}/l2s?withPrices=true&withStocks=true`;
    const response = await fetch(url, {
      signal,
      headers: { "x-fr-clientid": clientId(store), "user-agent": USER_AGENT, accept: "application/json" },
    });
    const text = await response.text();
    let body: any;
    try {
      body = JSON.parse(text);
    } catch {
      throw new Error(`${store} ${code} group ${group}: HTTP ${response.status}, not JSON: ${text.slice(0, 200)}`);
    }
    if (body?.status !== "ok") {
      // The catalog answers 404 with error code 25 for a price group the product does not have.
      if (body?.error?.code === 25 || body?.error?.httpStatusCode === 404 || response.status === 404) return null;
      throw new Error(`${store} ${code} group ${group}: HTTP ${response.status}, ${JSON.stringify(body).slice(0, 300)}`);
    }
    const { l2s = [], prices = {}, stocks = {} } = body.result ?? {};
    return l2s.map((l2: any): Variant => {
      const price = prices[l2.l2Id];
      const stock = stocks[l2.l2Id];
      const variant: Variant = { group, color: l2.color?.displayCode, size: l2.size?.displayCode, l2Id: l2.l2Id };
      if (price?.base?.value != null) variant.base = price.base.value;
      if (price?.promo?.value != null) variant.promo = price.promo.value;
      const currency = price?.base?.currency?.code ?? price?.promo?.currency?.code;
      if (currency) variant.currency = currency;
      if (stock?.statusCode) variant.status = stock.statusCode;
      if (typeof stock?.quantity === "number") variant.quantity = stock.quantity;
      return variant;
    });
  };

  return {
    tools: router(
      {
        variants: query(
          {
            description:
              "Every colour and size of one UNIQLO product in one store, across price groups 00 and 01, with base and promo price, currency, stock status and quantity.",
            input: object({
              store: string({ description: storeHelp }),
              code: string({ description: "Product code, such as E465185 (a -000 suffix is accepted)" }),
            }),
            output: object({
              store: string(),
              code: string(),
              groups: array(object({ group: string(), found: number({ description: "Variants in this group; 0 when the product has no such group" }) })),
              variants: array(VariantSchema),
            }),
          },
          async (_ctx, input) => {
            const store = checkStore(input.store);
            const code = checkCode(input.code);
            const groups = await Promise.all(GROUPS.map((group) => fetchGroup(store, code, group)));
            return {
              store,
              code,
              groups: GROUPS.map((group, i) => ({ group, found: groups[i]?.length ?? 0 })),
              variants: groups.flatMap((variants) => variants ?? []),
            };
          },
        ),
        compare: query(
          {
            description:
              "One UNIQLO product across stores, both price groups, in compact rows, to compare prices and stock between countries. Narrow it with size and colours; stores defaults to every store. Row keys: s store, g price group, c colour, z size, b base price, pr promo price (absent when none), cur currency, st stock status, q quantity.",
            input: object({
              code: string({ description: "Product code, such as E465185" }),
              stores: array(string({ description: storeHelp })).optional(),
              size: string({ description: "Size code to keep, such as 004 (M) or 005 (L)" }).optional(),
              colors: array(string({ description: "Colour code to keep, such as 09" })).optional(),
            }),
            output: object({
              code: string(),
              rows: array(
                object({
                  s: string(),
                  g: string(),
                  c: string(),
                  z: string(),
                  b: number().optional(),
                  pr: number().optional(),
                  cur: string().optional(),
                  st: string().optional(),
                  q: number().optional(),
                }),
              ),
              noGroup: array(string({ description: "Store and price group the product does not have; normal, not an error" })),
              errors: array(string()),
            }),
          },
          async (_ctx, input) => {
            const code = checkCode(input.code);
            // Each store once, so a repeated ID never adds requests.
            const stores = [...new Set((input.stores ?? STORE_IDS).map(checkStore))];
            const jobs = stores.flatMap((store) => GROUPS.map((group) => ({ store, group })));
            const rows: any[] = [];
            const noGroup: string[] = [];
            const errors: string[] = [];
            // At most 12 requests at a time, so a check of every store stays polite.
            let next = 0;
            const worker = async () => {
              while (next < jobs.length) {
                const { store, group } = jobs[next++]!;
                try {
                  const variants = await fetchGroup(store, code, group);
                  if (variants === null) {
                    noGroup.push(`${store} ${group}`);
                    continue;
                  }
                  for (const v of variants) {
                    if (input.size !== undefined && v.size !== input.size) continue;
                    if (input.colors !== undefined && !input.colors.includes(v.color)) continue;
                    const row: any = { s: store, g: group, c: v.color, z: v.size };
                    if (v.base !== undefined) row.b = v.base;
                    if (v.promo !== undefined) row.pr = v.promo;
                    if (v.currency) row.cur = v.currency;
                    if (v.status) row.st = v.status;
                    if (v.quantity !== undefined) row.q = v.quantity;
                    rows.push(row);
                  }
                } catch (error) {
                  errors.push(error instanceof Error ? error.message : String(error));
                }
              }
            };
            await Promise.all(Array.from({ length: Math.min(12, jobs.length) }, worker));
            const order = (r: any) => `${String(stores.indexOf(r.s)).padStart(2, "0")} ${r.g} ${r.c} ${r.z}`;
            rows.sort((a, b) => order(a).localeCompare(order(b)));
            return { code, rows, noGroup: noGroup.sort(), errors };
          },
        ),
      },
      {
        title: "UNIQLO",
        description: "Unofficial: prices and online stock read from UNIQLO's UK and EU web shops.",
        icons,
        instructions: `Prices and online stock from UNIQLO's web shops in the UK and 26 EU countries, read from the public API the shops use. Product codes look like E465185; they appear in product page URLs.

- A product can be sold in two price groups, 00 and 01, each with its own prices and stock. noGroup lists stores where the product has no such group; that is normal, not an error.
- A promo price on a STOCK_OUT variant cannot be bought.
- Prices differ between stores, even within the euro. Name the store with each price.
- Quantity is capped at 11, so 11 means 11 or more.
- A colour or size missing from the results is not sold in that store.

Use variants for every colour and size in one store, and compare for one product across stores.`,
      },
    ),
  };
});
