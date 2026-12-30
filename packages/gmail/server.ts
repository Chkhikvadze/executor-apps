// Google's own Gmail server for AI agents (an MCP server), for accounts on a person's own Google
// client whose project has the Gmail MCP API turned on. Each function here gives one of the curated tools (tools/gmail.ts) the
// result it returns for the Gmail API, and says plainly what the server cannot do.
//
// The server speaks MCP 2026-07-28 without sessions: every request names the client's capabilities,
// and a call Google wants confirmed answers with a question instead of a result. The person answers
// it, never this app. The exchange follows Stefan Beyer's work in UsefulSoftwareCo/executor#2759.
import type { MutationContext } from "apps";
import { array, object, string } from "apps";
import { forgetRoute, isShared, serverUrl, turnedOff, usageLimit } from "./route.js";
import { addresses, bare, labelIds, type ComposeInput, type GmailServer } from "./tools/gmail.js";
import { addresses as lookups, defined, GoogleError, htmlToText, type Address, type Base, type Target } from "./tools/shared.js";

const protocolVersion = "2026-07-28";
/** Questions Google may ask about one call before it is given up. */
const maxQuestions = 3;
const maxPage = 50;

/** What a call needs. The account check has no cache. */
type Calling = Pick<Base, "fetch" | "signal"> & Partial<Pick<Base, "cache">>;
type Asking = Calling & { readonly elicit?: MutationContext["elicit"] };

/** Why a feature stops here: the account's own rule, the missing feature, and what to do instead. */
export const missing = (what: string, instead: string) =>
  new Error(
    `Google's Gmail server for AI agents cannot ${what}, so nothing was done. This account is connected with its own Google client and the Gmail MCP API, and Executor uses such an account only through that server. ${instead}`,
  );

/** Google turned the call away for usage. It says when that ends only for the daily limit. */
const overLimit = (limit: "day" | "now") =>
  new Error(
    limit === "day"
      ? "Nothing was done: the daily limit Google sets for this Google project is reached. Everyone using the same Google project shares it. It resets at midnight Pacific time; try again after that."
      : "Nothing was done: Google refused this for now because of a usage limit. Try again later.",
  );

/** The person left a permission out: Google's sign-in page shows both unticked. */
class MissingPermission extends GoogleError {
  constructor() {
    super(403, "Nothing was done: the account's sign-in is missing a Gmail permission this needs. Reconnect it, and on Google's page tick both Gmail permissions; Google leaves them unticked.");
  }
}

/** A change that may or may not have happened: Google never confirmed it. */
class Unconfirmed extends Error {}

interface Reply {
  readonly id?: unknown;
  readonly error?: { readonly code?: number };
  readonly result?: {
    readonly resultType?: string;
    readonly isError?: boolean;
    readonly structuredContent?: Record<string, any>;
    readonly content?: readonly { readonly type?: string; readonly text?: string }[];
    readonly _meta?: Record<string, any>;
    readonly requestState?: string;
    readonly inputRequests?: Record<string, { readonly method?: string; readonly params?: Record<string, any> }>;
  };
}

const parse = (text: string, id: string): Reply | undefined => {
  const candidates = text.trimStart().startsWith("{") ? [text] : [...text.matchAll(/^data: ?(\{.*)$/gm)].map((line) => line[1]!);
  for (const candidate of candidates) {
    try {
      const reply: Reply = JSON.parse(candidate);
      if (reply.id === id) return reply;
    } catch {
      // Not a complete reply; the caller reports that none came.
    }
  }
};

/** What Google says when it refuses an account. It is about the account's client, never about its mail. */
const errorText = (text: string) => {
  try {
    const reply = JSON.parse(text);
    return String(reply.result?.content?.[0]?.text ?? reply.error?.message ?? "").slice(0, 300);
  } catch {
    return "";
  }
};

/** One request to the server. It is never sent again, whatever comes back. */
const send = async (ctx: Calling, target: Target, tool: string, args: object, answers: object, unknown: (why: string) => Error) => {
  const id = crypto.randomUUID();
  let response: Response;
  let text: string;
  try {
    response = await ctx.fetch(serverUrl, {
      method: "POST",
      signal: AbortSignal.any([ctx.signal, AbortSignal.timeout(60_000)]),
      headers: {
        Authorization: `Bearer ${target.account.fields.access_token}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": protocolVersion,
        "mcp-method": "tools/call",
        "mcp-name": tool,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id,
        method: "tools/call",
        params: {
          name: tool,
          arguments: args,
          ...answers,
          _meta: {
            "io.modelcontextprotocol/protocolVersion": protocolVersion,
            "io.modelcontextprotocol/clientInfo": { name: "Executor", version: "2" },
            "io.modelcontextprotocol/clientCapabilities": { elicitation: { form: {} } },
          },
        },
      }),
    });
    text = await response.text();
  } catch {
    throw unknown("the connection ended first");
  }
  const limit = usageLimit(response.status, response.ok ? "" : text);
  if (limit !== undefined) throw overLimit(limit);
  if (turnedOff(response.status, text)) {
    await forgetRoute(ctx, target.account);
    throw new GoogleError(403, "Nothing was done: the Gmail MCP API is turned off in this account's Google project. Try again: Executor then uses the Gmail API for this account, as it does without the Gmail MCP API.");
  }
  // An ended sign-in works nowhere. Forgetting it lets another connection of the same address take over.
  if (response.status === 401) {
    await forgetRoute(ctx, target.account);
    throw new GoogleError(401, "Nothing was done: the account's sign-in has ended or was revoked. Reconnect the Google account in Executor.");
  }
  if (response.status === 403) {
    const said = errorText(text);
    if (/insufficient.{0,40}scope/i.test(said)) throw new MissingPermission();
    throw new GoogleError(
      403,
      `Nothing was done: Google's Gmail server for AI agents refused this account.${said ? ` It said: "${said}"` : ""} If its Google client is not marked for agents, open the client in the Google Cloud console and select "Use this client for an AI-powered agent", or create a new client with it, then reconnect the account in Executor.`,
    );
  }
  // 408 says only that Google stopped waiting, not that nothing happened.
  if (response.status >= 400 && response.status < 500 && response.status !== 408) throw new GoogleError(response.status);
  const reply = response.ok ? parse(text, id) : undefined;
  if (reply === undefined) throw unknown(response.ok ? "its answer could not be read" : `it answered ${response.status}`);
  return reply;
};

/** Puts Google's question to the person, in Google's words, and returns the answer Google expects. */
const ask = async (ctx: Asking, target: Target, params: Record<string, any> | undefined, title: unknown) => {
  const stopped = (why: string) => new Error(`Nothing was done: Google asks for confirmation before it does this, and ${why}`);
  if (ctx.elicit === undefined || params === undefined || (params.mode ?? "form") !== "form")
    throw stopped("the question could not be shown here. Run this where a person can answer.");
  let answer;
  try {
    answer = await ctx.elicit({
      mode: "form",
      message: `Google asks the person, for ${target.email}:${typeof title === "string" ? ` ${title}` : ""}\n\n${String(params.message ?? "")}`,
      requestedSchema: params.requestedSchema,
    });
  } catch {
    throw stopped("the question could not be shown or was not answered in time. Run this where a person can answer.");
  }
  const content = answer.action === "accept" ? (answer.content ?? {}) : undefined;
  if (content === undefined || Object.values(content).includes("DENY_ONCE"))
    throw stopped("the person declined. Do not try again or another way unless they ask for it.");
  return { action: "accept", content };
};

/**
 * Calls one of the server's tools. `write` says what the call changes, for the error when Google
 * never confirms it; such a call may have worked, so it is not repeated here or on the Gmail API.
 */
const call = async (ctx: Asking, target: Target, tool: string, args: object, write?: { readonly check: string }): Promise<Record<string, any>> => {
  const unknown = (why: string) =>
    write
      ? new Unconfirmed(`Gmail did not confirm this (${why}), so it may or may not have happened. Before retrying, ${write.check}, so it is not done twice.`)
      : new Error(`Google's Gmail server did not answer this read (${why}). Wait a moment, then retry.`);
  let answers = {};
  for (let asked = 0; asked <= maxQuestions; asked++) {
    const { result, error } = await send(ctx, target, tool, args, answers, unknown);
    if (error !== undefined) {
      const limit = usageLimit(200, JSON.stringify(error));
      if (limit !== undefined) throw overLimit(limit);
      // JSON-RPC refusals of the request itself: the tool never ran.
      if ([-32700, -32600, -32601, -32602, -32021].includes(error.code ?? 0))
        throw new Error("Google's Gmail server refused the request as invalid, so nothing was done: check the IDs and values passed.");
      throw unknown(`it reported error ${error.code ?? "without a code"}`);
    }
    if (result === undefined) throw unknown("its answer was empty");
    if (result.resultType === "input_required") {
      const responses: Record<string, unknown> = {};
      for (const [key, request] of Object.entries(result.inputRequests ?? {})) {
        if (request.method !== "elicitation/create") throw new Error("Nothing was done: Google asked for something Executor cannot provide.");
        responses[key] = await ask(ctx, target, request.params, result._meta?.title);
      }
      answers = defined({ inputResponses: responses, requestState: result.requestState });
      continue;
    }
    if (result.isError) {
      const stated = result._meta?.["google.com/error"];
      const reason = stated?.details?.find((detail: any) => typeof detail?.reason === "string")?.reason;
      const text = result.content?.find((part) => part.type === "text")?.text ?? "";
      if (reason === "UserDeniedAction" || /user declined the confirmation/i.test(text))
        throw new Error("Nothing was done: the person declined Google's question. Do not try again or another way unless they ask for it.");
      const limit = usageLimit(stated?.code === 429 ? 429 : 200, JSON.stringify(stated ?? {}) + text);
      if (limit !== undefined) throw overLimit(limit);
      if (reason === "AdminPolicyBlock") throw new Error("Nothing was done: the organization's Google Workspace administrator does not allow agents to do this.");
      // The server states an ordinary refusal only in words, with status 200.
      if (/^(Requested entity was not found|Invalid id value)/i.test(text)) throw new GoogleError(404, "No such mail, conversation, draft or label in this account, so nothing was done. Check the ID, or search for it again.");
      if (/^Invalid \w+( \w+)?|not authorized\/disabled/i.test(text)) throw new GoogleError(400, "Nothing was done: Google refused the request as invalid. Check the IDs and values passed.");
      if (typeof stated?.code === "number" && stated.code >= 400 && stated.code < 500 && stated.code !== 408) throw new GoogleError(stated.code);
      throw unknown("it reported a failure");
    }
    if (result.structuredContent) return result.structuredContent;
    const text = result.content?.find((part) => part.type === "text")?.text;
    try {
      return text ? JSON.parse(text) : {};
    } catch {
      // The tool ran; only its description of the result is unreadable.
      return {};
    }
  }
  throw new Error("Nothing was done: Google kept asking for confirmation.");
};

interface ServerMessage {
  readonly id?: string;
  readonly threadId?: string;
  readonly date?: string;
  readonly sender?: string;
  readonly toRecipients?: readonly string[];
  readonly ccRecipients?: readonly string[];
  readonly bccRecipients?: readonly string[];
  readonly subject?: string;
  readonly snippet?: string;
  readonly labelIds?: readonly string[];
  readonly plaintextBody?: string;
  readonly htmlBody?: string;
  readonly attachments?: readonly { readonly filename?: string; readonly mimeType?: string }[];
}

const list = (values: readonly string[] | undefined) => (values ?? []).join(", ");
const time = (date: string | undefined) => (date && !Number.isNaN(Date.parse(date)) ? new Date(date).toISOString() : "");

const labelsKey = "google-server-labels";
const Labels = array(object({ id: string(), name: string() }));
const labelList = async (ctx: Asking, target: Target) => {
  const { labels = [] } = await call(ctx, target, "list_labels", {});
  return labels.map((label: any) => ({ id: String(label.labelId), name: String(label.name ?? label.displayName ?? label.labelId) }));
};
const byId = (labels: readonly { readonly id: string; readonly name: string }[]) => new Map(labels.map(({ id, name }) => [id, name]));

/**
 * The names of the labels on these messages. Google counts every request towards a daily limit, so
 * the account's own labels are read only when a message carries one, and kept for ten minutes.
 */
const namesOn = async (ctx: Base, target: Target, messages: readonly ServerMessage[]): Promise<Map<string, string>> => {
  const own = new Set(messages.flatMap(({ labelIds: ids }) => ids ?? []).filter((id) => !/^[A-Z_]+$/.test(id)));
  if (own.size === 0) return new Map();
  const options = {
    key: labelsKey,
    schema: Labels,
    freshFor: "10 minutes",
    stale: "revalidate",
    load: ({ fetch, signal }: Calling) => labelList({ fetch, signal, cache: ctx.cache }, target),
  } as const;
  const kept = ctx.cache.forAccount(target.account);
  const names = byId(await kept.get(options));
  return [...own].every((id) => names.has(id)) ? names : byId(await kept.revalidate(options));
};
/** Forgets the kept label names, after a change to a label. */
const forgetLabels = (ctx: Calling, target: Target) => ctx.cache?.forAccount(target.account).invalidate(labelsKey);

const summary = (target: Target, message: ServerMessage, labels: Map<string, string>) => ({
  account: target.email,
  messageId: message.id ?? "",
  threadId: message.threadId ?? "",
  from: message.sender ?? "",
  to: list(message.toRecipients),
  subject: message.subject ?? "",
  date: time(message.date),
  snippet: message.snippet ?? "",
  unread: message.labelIds?.includes("UNREAD") ?? false,
  labels: (message.labelIds ?? []).filter((id) => id !== "UNREAD").map((id) => labels.get(id) ?? id),
});

const body = (message: ServerMessage) => message.plaintextBody?.trim() || htmlToText(message.htmlBody ?? "");

const attached = (message: ServerMessage) => ({
  attachments: (message.attachments ?? []).map(({ filename, mimeType }) => ({
    messageId: message.id ?? "",
    filename: filename || "(no name)",
    mimeType: mimeType || "application/octet-stream",
  })),
  ...(message.attachments?.length ? { attachmentsNote: "Google's Gmail server lists attachments but cannot open them. The person can open them in Gmail." } : {}),
});

const full = (target: Target, message: ServerMessage, labels: Map<string, string>) => ({
  ...summary(target, message, labels),
  cc: list(message.ccRecipients),
  body: body(message),
  ...attached(message),
});

/** Results Google held back, by its reason, so a search never looks complete when it is not. */
const heldBack = (target: Target, omitted: any): string[] =>
  (omitted?.omittedReasonCounts ?? []).map(
    ({ omittedCount, reason }: any) => `Google left ${omittedCount ?? "some"} result(s) out for ${target.email}: ${String(reason ?? "no reason given").toLowerCase().replaceAll("_", " ")}.`,
  );

/** Reads pages of `field` until `max` items. */
const pages = async (ctx: Asking, target: Target, tool: string, args: object, field: string, max: number, notes: string[]) => {
  const items: any[] = [];
  let pageToken: string | undefined;
  do {
    const page = await call(ctx, target, tool, defined({ ...args, pageSize: Math.min(max - items.length, maxPage), pageToken }));
    items.push(...(page[field] ?? []));
    notes.push(...heldBack(target, page.omittedContent));
    pageToken = page.nextPageToken || undefined;
  } while (pageToken && items.length < max);
  return items.slice(0, max);
};

/** Plain addresses, the only form the server takes: `Ann <ann@example.com>` becomes ann@example.com. */
const plain = (values: readonly string[] | undefined) => (values ?? []).flatMap(addresses).map(bare);

const sentCheck = { check: "search Sent (gmail.search with in:sent) for it" };
const draftCheck = { check: "look for it with gmail.drafts" };

const checkSender = (target: Target, input: ComposeInput) => {
  if (input.from !== undefined && bare(input.from) !== target.email.toLowerCase())
    throw missing("send from another address of the account", "Leave `from` out to send from the account's main address, or the person can send it from Gmail.");
};

/** The fields every message has; a reply-all with its own cc also keeps the original's other recipients. */
const fields = async (ctx: Asking, target: Target, input: ComposeInput) => {
  const to = plain(input.to);
  let cc = plain(input.cc);
  if (input.replyToMessageId && input.replyAll && (to.length > 0 || cc.length > 0)) {
    const original: ServerMessage = await call(ctx, target, "get_message", { messageId: input.replyToMessageId, messageFormat: "METADATA_ONLY" });
    const others = plain([...(original.toRecipients ?? []), ...(original.ccRecipients ?? [])]);
    cc = [...new Set([...cc, ...others.filter((address) => address !== target.email.toLowerCase() && !to.includes(address))])];
  }
  const bcc = plain(input.bcc);
  return {
    ...(to.length ? { to } : {}),
    ...(cc.length ? { cc } : {}),
    ...(bcc.length ? { bcc } : {}),
    ...(input.html ? { htmlBody: input.body } : { body: input.body }),
  };
};

export const server: GmailServer = {
  async search(ctx, target, query, max, notes) {
    const threads = await pages(ctx, target, "search_threads", { query, view: "THREAD_VIEW_MINIMAL" }, "threads", max, notes);
    const labels = await namesOn(ctx, target, threads.flatMap(({ messages = [] }) => messages));
    return threads.flatMap(({ id, messageCount, messages = [] }: { id: string; messageCount?: number; messages?: ServerMessage[] }) => {
      const latest = [...messages].sort((a, b) => time(a.date).localeCompare(time(b.date))).at(-1);
      if (latest === undefined) return [];
      return [
        {
          ...summary(target, { threadId: id, ...latest }, labels),
          messageCount: messageCount ?? messages.length,
          unread: messages.some((message) => message.labelIds?.includes("UNREAD")),
        },
      ];
    });
  },
  async readThread(ctx, target, threadId) {
    const thread = await call(ctx, target, "get_thread", { threadId, messageFormat: "FULL_CONTENT" });
    const messages: ServerMessage[] = thread.messages ?? [];
    const labels = await namesOn(ctx, target, messages);
    return defined({
      account: target.email,
      threadId,
      messages: messages.map((message) => full(target, { threadId, ...message }, labels)),
      note: (thread.messageCount ?? 0) > messages.length ? "Google's Gmail server left some of this thread out, such as drafts." : undefined,
    });
  },
  async readMessage(ctx, target, messageId) {
    const message: ServerMessage = await call(ctx, target, "get_message", { messageId, messageFormat: "FULL_CONTENT" });
    return full(target, message, await namesOn(ctx, target, [message]));
  },
  async labels(ctx, target) {
    const { labels = [] } = await call(ctx, target, "list_labels", {});
    return labels.map((label: any) => ({
      account: target.email,
      id: label.labelId ?? "",
      name: label.name ?? label.displayName ?? "",
      type: String(label.labelType ?? "").toLowerCase().replace("label_type_", ""),
      unreadThreads: label.threadsUnread ?? null,
      threads: label.threadsTotal ?? null,
    }));
  },
  async send(ctx, target, input) {
    checkSender(target, input);
    const message = await fields(ctx, target, input);
    if (!input.replyToMessageId && !message.to && !message.cc && !message.bcc) throw new Error("Pass at least one recipient.");
    if (input.replyToMessageId && input.subject !== undefined && !message.to)
      throw new Error("Nothing was sent. A reply with its own subject needs `to` for this account: pass it, or leave `subject` out to answer the sender.");
    const sent =
      input.replyToMessageId && input.subject === undefined
        ? await call(ctx, target, "reply", { messageId: input.replyToMessageId, ...message, replyAll: input.replyAll ?? false }, sentCheck)
        : await call(ctx, target, "send_message", defined({ ...message, subject: input.subject ?? "", replyToMessageId: input.replyToMessageId }), sentCheck);
    // Google picks a plain reply's recipients, so read back where it went. It has gone either way.
    let shown: ServerMessage = sent;
    if (sent.id && !sent.toRecipients)
      shown = await call(ctx, target, "get_message", { messageId: sent.id, messageFormat: "MINIMAL" }).catch(() => sent);
    return {
      account: target.email,
      messageId: sent.id ?? null,
      threadId: sent.threadId ?? null,
      to: shown.toRecipients ?? message.to ?? [],
      cc: shown.ccRecipients ?? message.cc ?? [],
      subject: shown.subject ?? input.subject ?? "",
    };
  },
  async draft(ctx, target, input) {
    checkSender(target, input);
    const message = await fields(ctx, target, input);
    let { subject } = input;
    let recipients = {};
    if (input.replyToMessageId && (subject === undefined || !message.to)) {
      const original: ServerMessage = await call(ctx, target, "get_message", { messageId: input.replyToMessageId, messageFormat: "MINIMAL" });
      subject ??= /^re:/i.test(original.subject ?? "") ? original.subject : `Re: ${original.subject ?? ""}`;
      const own = plain([original.sender ?? ""])[0] === target.email.toLowerCase();
      if (!message.to) recipients = { to: own ? plain(original.toRecipients) : plain([original.sender ?? ""]) };
    }
    const draft = await call(
      ctx,
      target,
      "create_draft",
      defined({ ...message, ...recipients, subject: subject ?? "", replyToMessageId: input.replyToMessageId }),
      draftCheck,
    );
    return { account: target.email, draftId: draft.id ?? null, messageId: draft.messageId ?? null, threadId: draft.threadId ?? null };
  },
  async drafts(ctx, target, query, max, notes) {
    const drafts = await pages(ctx, target, "list_drafts", defined({ query, view: "DRAFT_VIEW_FULL" }), "drafts", max, notes);
    return drafts.map((draft: ServerMessage & { messageId?: string }) => ({
      account: target.email,
      draftId: draft.id ?? "",
      messageId: draft.messageId ?? "",
      threadId: draft.threadId ?? "",
      to: list(draft.toRecipients),
      cc: list(draft.ccRecipients),
      subject: draft.subject ?? "",
      date: time(draft.date),
      snippet: draft.snippet ?? "",
    }));
  },
  async readDraft(ctx, target, draftId) {
    const draft: ServerMessage & { messageId?: string } = await call(ctx, target, "get_draft", { draftId, messageFormat: "FULL_CONTENT" });
    return {
      account: target.email,
      draftId,
      messageId: draft.messageId ?? "",
      threadId: draft.threadId ?? "",
      from: draft.sender ?? "",
      to: list(draft.toRecipients),
      cc: list(draft.ccRecipients),
      bcc: list(draft.bccRecipients),
      subject: draft.subject ?? "",
      body: body(draft),
      ...attached({ ...draft, id: draft.messageId }),
      cannotSend: "Google's Gmail server for AI agents cannot send a saved draft exactly as it was approved. Send the same content with send, or the person can send the draft from Gmail.",
    };
  },
  async updateDraft(ctx, target, draftId, input) {
    checkSender(target, input);
    if (input.replyToMessageId !== undefined)
      throw missing("turn a saved draft into a reply", "Save a new draft with draft and replyToMessageId instead.");
    const message = await fields(ctx, target, input);
    // The server keeps every field left out, while updateDraft replaces the whole draft.
    const now: ServerMessage = await call(ctx, target, "get_draft", { draftId, messageFormat: "FULL_CONTENT" });
    const kept = [
      ...(now.toRecipients?.length && !message.to ? ["to"] : []),
      ...(now.ccRecipients?.length && !message.cc ? ["cc"] : []),
      ...(now.bccRecipients?.length && !message.bcc ? ["bcc"] : []),
      ...(now.subject && !input.subject ? ["subject"] : []),
    ];
    if (kept.length > 0)
      throw missing(`empty a saved draft's ${kept.join(", ")}`, "Pass a value for each, save a new draft with draft, or the person can change it in Gmail.");
    const draft = await call(ctx, target, "update_draft", defined({ draftId, ...message, subject: input.subject }), {
      check: "read it with gmail.readDraft",
    });
    return defined({
      account: target.email,
      draftId: draft.id ?? draftId,
      messageId: draft.messageId ?? null,
      threadId: draft.threadId ?? null,
      warning: now.attachments?.length ? `The draft's ${now.attachments.length} attachment(s) were removed with the old content.` : undefined,
    });
  },
  async modify(ctx, target, change) {
    // A name must mean what it means now, so these labels are read afresh, and only when named.
    const labels = change.addLabels.length + change.removeLabels.length > 0 ? byId(await labelList(ctx, target)) : new Map<string, string>();
    const add = [...new Set([...labelIds(labels, change.addLabels), ...change.addSystem])];
    const remove = [...new Set([...labelIds(labels, change.removeLabels), ...change.removeSystem])];
    const steps = [
      ...(change.trash ? [{ tool: "trash_thread", args: {}, says: "moved to trash" }] : []),
      ...(add.length ? [{ tool: "label_thread", args: { labelIds: add }, says: `given ${add.join(", ")}` }] : []),
      ...(remove.length ? [{ tool: "unlabel_thread", args: { labelIds: remove }, says: `cleared of ${remove.join(", ")}` }] : []),
    ];
    // One change at a time, each thread once: Google may ask the person about any of them.
    const threads = [...new Set(change.threadIds)];
    const done: string[] = [];
    for (const threadId of threads)
      for (const { tool, args, says } of steps) {
        try {
          await call(ctx, target, tool, { threadId, ...args }, { check: "read the thread with gmail.readThread" });
        } catch (error) {
          if (done.length === 0 && threads.length === 1 && steps.length === 1) throw error;
          const why = error instanceof Error ? error.message : String(error);
          throw new Error(
            `Stopped at thread ${threadId}, which was to be ${says}. That step: ${why} Before it, ${done.length === 0 ? "nothing had changed" : `these were changed and stay so: ${done.join("; ")}`}. Nothing after it was tried.`,
          );
        }
        done.push(`${threadId} ${says}`);
      }
    return { account: target.email, threads: threads.length, added: add, removed: remove, trashed: change.trash };
  },
  cannotSendDraft: () => missing("send a saved draft exactly as it was approved", "Send the same content with send, or the person can send the draft from Gmail."),
  cannotDeleteDraft: () => missing("delete a draft", "The person can delete it in Gmail."),
  cannotOpenAttachment: () => missing("open attachments", "The person can open it in Gmail."),
};

/**
 * The account's address, from its Gmail profile. Google's server has no profile, so when the Gmail
 * API refuses an account on its own client, the address is the one most of its latest sent mail came
 * from.
 */
export const address: Address = async (load, account) => {
  try {
    return await lookups.gmail(load, account);
  } catch (error) {
    if (isShared(account)) throw error;
    const target = { account, email: "this Gmail account" };
    const sent = await call(load, target, "search_threads", { query: "in:sent", pageSize: 20, view: "THREAD_VIEW_METADATA_ONLY" }).catch((refused) => {
      throw refused instanceof MissingPermission ? refused : error;
    });
    const counts = new Map<string, number>();
    for (const message of (sent.threads ?? []).flatMap((thread: any) => thread.messages ?? []) as ServerMessage[])
      if (message.sender && message.labelIds?.includes("SENT")) counts.set(message.sender, (counts.get(message.sender) ?? 0) + 1);
    const [most] = [...counts].sort((a, b) => b[1] - a[1]);
    if (most === undefined) throw error;
    return bare(most[0]);
  }
};

const visibility = { labelShow: "LABEL_SHOW", labelShowIfUnread: "LABEL_SHOW_IF_UNREAD", labelHide: "LABEL_HIDE" } as const;
const labelFields = (label: any) =>
  defined({
    displayName: label.name,
    labelListVisibility: visibility[label.labelListVisibility as keyof typeof visibility],
    messageListVisibility: label.messageListVisibility?.toUpperCase(),
    color: label.color,
  });
const restLabel = (label: any) => defined({ id: label.labelId, name: label.name ?? label.displayName });

/** A filter's conditions. The server names excluded words apart, and not together with `query`. */
const serverFilter = ({ criteria = {}, action = {} }: any) => {
  if (action.forward) throw missing("forward mail with a filter", "The person can add forwarding in Gmail's settings.");
  const { negatedQuery, query, excludeChats, sizeComparison, ...same } = criteria;
  if (excludeChats) throw missing("exclude chats in a filter", "Leave excludeChats out.");
  return {
    criteria: defined({
      ...same,
      sizeComparison: sizeComparison === "unspecified" ? undefined : sizeComparison?.toUpperCase(),
      query: negatedQuery ? [query, `-{${negatedQuery}}`].filter(Boolean).join(" ") : query,
    }),
    action: defined({ addLabelIds: action.addLabelIds, removeLabelIds: action.removeLabelIds }),
  };
};
const quoted = (words: readonly string[] | undefined) => words?.map((word) => (/\s/.test(word) ? `"${word}"` : word)).join(" OR ");
const restFilter = ({ id, criteria = {}, action = {} }: any) => {
  const { containWords, doesNotContainWords, query, sizeComparison, ...same } = criteria;
  return {
    id,
    criteria: defined({
      ...same,
      query: query || quoted(containWords) || undefined,
      negatedQuery: quoted(doesNotContainWords) || undefined,
      sizeComparison: sizeComparison?.toLowerCase(),
    }),
    action,
  };
};

/**
 * The complete Gmail API's requests for these accounts: the label and filter operations Google's
 * server has go there, and every other one is refused with the reason, never sent to the Gmail API.
 */
export const restThroughServer = async (ctx: Asking, target: Target, request: Request): Promise<Response> => {
  const path = new URL(request.url).pathname.replace(/^\/gmail\/v1\/users\/[^/]+/, "");
  const operation = `${request.method} ${path}`;
  const input: any = request.method === "GET" ? {} : JSON.parse((await request.text()) || "{}");
  const check = { check: "list the labels or filters again" };
  if (operation === "GET /labels") {
    const { labels = [] } = await call(ctx, target, "list_labels", {});
    return Response.json({ labels: labels.map(restLabel) });
  }
  // The kept names are forgotten however it ends: a change whose outcome is unknown may have happened.
  if (operation === "POST /labels")
    return Response.json(restLabel(await call(ctx, target, "create_label", labelFields(input), check).finally(() => forgetLabels(ctx, target))));
  const label = /^(?:PATCH|PUT) \/labels\/([^/]+)$/.exec(operation)?.[1];
  if (label) {
    const change = { labelId: decodeURIComponent(label), ...labelFields(input) };
    return Response.json(restLabel(await call(ctx, target, "update_label", change, check).finally(() => forgetLabels(ctx, target))));
  }
  if (operation === "GET /settings/filters") {
    const filters = await pages(ctx, target, "list_filters", {}, "filters", 1000, []);
    return Response.json({ filter: filters.map(restFilter) });
  }
  if (operation === "POST /settings/filters")
    return Response.json(restFilter(await call(ctx, target, "create_filter", serverFilter(input), check)));
  throw missing(
    "do this Gmail API operation",
    "Use the tools at the top level of this app, or `api` to list, create and change labels and to list and create filters. The person can do anything else in Gmail.",
  );
};
