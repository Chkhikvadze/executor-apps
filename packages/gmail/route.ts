// Which way an account's calls go: through Google's own Gmail server for AI agents, or to the Gmail
// API as before. Google's server takes an account whose Google project has the Gmail MCP API turned
// on. Anything short of a clear yes from it keeps the Gmail API.
import { boolean, number, object } from "apps";
import type { Account, Base } from "./tools/shared.js";

export const serverUrl = "https://gmailmcp.googleapis.com/mcp/v1";

const day = 86_400_000;
/** When Google's server last accepted the account. */
const acceptedKey = "google-server-accepted";
const askedKey = "google-server-asked";
const Accepted = object({ at: number() });
const Asked = object({ yes: boolean(), accepted: boolean() });

/** The part of an account that says whose OAuth client it came through. */
type Marked = Account & { readonly headers?: () => Record<string, string> };

/**
 * Whether the account is on Executor's shared Google client. Executor supplies ready-made sign-in
 * headers for that client's accounts only. Every other account has none, because this provider
 * declares no `request`, and then `headers()` says so. Do not declare `request` on the Gmail
 * provider: every account would have headers. Any other outcome counts as shared.
 */
export const isShared = (account: Marked): boolean => {
  if (typeof account.headers !== "function") return true;
  try {
    account.headers();
    return true;
  } catch (error) {
    return !(error instanceof TypeError && /declares no request/.test(error.message));
  }
};

/** Whether a refusal is about usage rather than the sign-in, and whether it names a daily limit. */
export const usageLimit = (status: number, text: string): "day" | "now" | undefined => {
  if (![200, 403, 429].includes(status)) return;
  const limited = status === 429 || /RESOURCE_EXHAUSTED|rateLimitExceeded|RATE_LIMIT_EXCEEDED|dailyLimitExceeded|quotaExceeded|quota exceeded/i.test(text);
  if (!limited) return;
  return /dailyLimitExceeded|daily limit|per[ _-]?day/i.test(text) ? "day" : "now";
};

/** Google's refusal when the account's Google project does not have the Gmail MCP API turned on. */
export const turnedOff = (status: number, text: string) => status === 403 && /SERVICE_DISABLED|API has not been used in project|or it is disabled/i.test(text);

/**
 * Asks Google's server for the account's labels: a read. Only a well-formed success is a yes. A reached daily limit also sends the account to the
 * server, for now: only a Google project whose accounts already use the server can reach it.
 */
const ask = async ({ fetch, signal }: Pick<Base, "fetch" | "signal">, account: Account) => {
  const no = { yes: false, accepted: false };
  try {
    const response = await fetch(serverUrl, {
      method: "POST",
      signal: AbortSignal.any([signal, AbortSignal.timeout(5_000)]),
      headers: {
        Authorization: `Bearer ${account.fields.access_token}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_labels", arguments: {} } }),
    });
    const text = await response.text();
    if (!response.ok) return { yes: usageLimit(response.status, text) === "day", accepted: false };
    const reply = JSON.parse(text.startsWith("{") ? text : (/^data: ?(\{.*)$/m.exec(text)?.[1] ?? ""));
    if (reply.error !== undefined || reply.result?.isError === true) return { yes: usageLimit(200, text) === "day", accepted: false };
    const accepted = reply.jsonrpc === "2.0" && reply.id === 1 && Array.isArray(reply.result?.content);
    return { yes: accepted, accepted };
  } catch {
    return no;
  }
};

/**
 * Whether this account goes through Google's server. Once the server has accepted an account, it
 * stays there through limits, outages, refusals and answers that say nothing: only an ended
 * sign-in, turning the API off in the Google project (`forgetRoute`) or a reconnect ends that. Until then the server is asked, at most once a minute.
 * The app's cache keeps the acceptance for a week after its last use; a new version of the app, whose
 * cache starts empty, asks once.
 */
export const throughServer = async (ctx: Base, account: Account): Promise<boolean> => {
  if (isShared(account)) return false;
  const kept = ctx.cache.forAccount(account);
  const accept = () => kept.write([{ key: acceptedKey, value: { at: Date.now() } }], "7 days");
  const known = await kept.read(acceptedKey, Accepted);
  if (known !== undefined) {
    if (Date.now() - known.at > day) await accept();
    return true;
  }
  const asked = await kept.get({
    key: askedKey,
    schema: Asked,
    freshFor: "1 minute",
    stale: "revalidate",
    load: (load: Pick<Base, "fetch" | "signal">) => ask(load, account),
  });
  if (asked.accepted) await accept();
  return asked.yes;
};

/** Forgets the acceptance, after Google said that the sign-in has ended or the project's Gmail MCP API is off. */
export const forgetRoute = async (ctx: Partial<Base>, account: Account) => {
  const kept = ctx.cache?.forAccount(account);
  await Promise.all([kept?.invalidate(acceptedKey), kept?.invalidate(askedKey)]);
};
