// Accounts on a person's own Google client, marked for agents, go through Google's Gmail server;
// every other account stays on the Gmail API. Runs the package through the apps host against a
// recording fake of both. People, mail and tokens are synthetic. Run with `bun test packages/gmail`.
import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";
import { hostPackage, memoryCache, Reply, type Host, type HostOptions, type Recorded, type TestAccount } from "../../scripts/fake-google.ts";

const own: TestAccount = { id: "acc_own", token: "own-token" };
const shared: TestAccount = { id: "acc_shared", token: "shared-token", shared: true };
const unmarked: TestAccount = { id: "acc_unmarked", token: "unmarked-token" };
const emails: Record<string, string> = { "own-token": "own@example.com", "own-token-2": "own@example.com", "shared-token": "shared@example.com", "unmarked-token": "unmarked@example.com" };

const bearer = (request: Recorded) => (request.authorization ?? "").replace("Bearer ", "");
const rpc = (request: Recorded) => JSON.parse(request.body.toString());
const toServer = (request: Recorded) => request.host === "gmailmcp.googleapis.com";
const result = (id: unknown, value: object) => ({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(value) }], structuredContent: value } });

const ann = {
  id: "m1",
  threadId: "t1",
  date: "2026-12-01T10:00:00Z",
  sender: "ann@example.com",
  toRecipients: ["own@example.com", "bob@example.com"],
  ccRecipients: ["cat@example.com"],
  subject: "Lunch",
  snippet: "Friday?",
  labelIds: ["INBOX", "UNREAD", "Label_1"],
  plaintextBody: "Friday?",
  attachments: [{ filename: "menu.pdf", mimeType: "application/pdf" }],
};
const answers: Record<string, (args: any) => object> = {
  list_labels: () => ({ labels: [{ labelId: "INBOX", name: "INBOX", labelType: "SYSTEM" }, { labelId: "Label_1", name: "Friends", labelType: "USER", threadsTotal: 7, threadsUnread: 2 }] }),
  search_threads: () => ({ threads: [{ id: "t1", messageCount: 1, messages: [ann] }] }),
  get_thread: () => ({ id: "t1", messageCount: 2, messages: [ann] }),
  get_message: () => ann,
  send_message: ({ to }) => ({ id: "s1", threadId: "t9", toRecipients: to }),
  reply: () => ({ id: "s2", threadId: "t1" }),
  create_draft: () => ({ id: "d1", messageId: "m9", threadId: "t9" }),
  get_draft: () => ({ id: "d1", messageId: "m9", threadId: "t9", toRecipients: ["ann@example.com"], subject: "Plan", plaintextBody: "Hi" }),
  update_draft: () => ({ id: "d1", messageId: "m10", threadId: "t9" }),
  list_drafts: () => ({ drafts: [{ id: "d1", messageId: "m9", threadId: "t9", subject: "Plan", date: "2026-12-02T10:00:00Z" }] }),
};

/** The fake Google: its server takes only `own-token`, as it takes only clients marked for agents. */
const google = (over: (tool: string, body: any, request: Recorded) => unknown = () => undefined) => (request: Recorded) => {
  if (toServer(request)) {
    const body = rpc(request);
    const special = over(body.params.name, body, request);
    if (special !== undefined) return special;
    if (bearer(request) !== "own-token") return new Reply(403);
    return result(body.id, answers[body.params.name]?.(body.params.arguments) ?? {});
  }
  if (request.path.endsWith("/profile")) return { emailAddress: emails[bearer(request)] };
  if (request.path.endsWith("/labels")) return { labels: [{ id: "INBOX", name: "INBOX" }] };
  if (request.path.endsWith("/threads")) return { threads: [] };
  return { id: "rest-1", threadId: "rest-t" };
};

let host: Host;
let running = false;
const close = async () => {
  if (running) await host.close();
  running = false;
};
const open = async (accounts: readonly TestAccount[], options: HostOptions = {}, over?: Parameters<typeof google>[0]) => {
  // A host takes over the global fetch until it is closed, so there is never more than one.
  await close();
  host = await hostPackage("gmail", { accounts, ...options });
  running = true;
  host.answer(google(over));
  return host;
};
const ok = async (tool: string, input: unknown) => {
  const called = await host.call(tool, input, { approve: true });
  assert.ok(called.ok, `${tool} failed: ${JSON.stringify(called)}`);
  return called.value;
};
const fails = async (tool: string, input: unknown) => {
  const called = await host.call(tool, input, { approve: true });
  assert.ok(!called.ok, `${tool} did not fail`);
  return JSON.stringify(called.error);
};
/** Calls to Google's server other than the question which way the account goes. */
const served = () => host.requests.filter(toServer).map(rpc).filter(({ id }) => id !== 1).map(({ params }) => params);
const restWrites = () => host.requests.filter((request) => !toServer(request) && request.method !== "GET");
afterEach(close);

const mail = { to: ["Ann <ann@example.com>"], subject: "Lunch", body: "Friday?" };
const question = (id: unknown) => ({
  jsonrpc: "2.0",
  id,
  result: {
    resultType: "input_required",
    _meta: { title: "Confirm Send" },
    requestState: "state-1",
    inputRequests: {
      approval_choice: {
        method: "elicitation/create",
        params: {
          mode: "form",
          message: "Send **Lunch** to ann@example.com",
          requestedSchema: {
            type: "object",
            required: ["approval_choice"],
            properties: { approval_choice: { type: "string", title: "Allow Executor to send?", enum: ["ALLOW_ONCE", "ALLOW_TOOL_ALWAYS", "DENY_ONCE"], enumNames: ["Allow once", "Always allow", "Don't allow"] } },
          },
        },
      },
    },
  },
});

describe("which way an account goes", () => {
  test("an account on Executor's shared client never reaches Google's server", async () => {
    await open([shared]);
    await ok("search", { query: "lunch" });
    await ok("send", mail);
    assert.equal(host.requests.filter(toServer).length, 0);
    assert.equal(restWrites().length, 1);
  });
  test("an own client Google's server refuses stays on the Gmail API", async () => {
    await open([unmarked]);
    await ok("send", mail);
    assert.equal(served().length, 0);
    assert.equal(restWrites().length, 1);
  });
  test("an own client marked for agents goes through Google's server", async () => {
    await open([own]);
    const sent = await ok("send", mail);
    assert.deepEqual(sent, { account: "own@example.com", messageId: "s1", threadId: "t9", to: ["ann@example.com"], cc: [], subject: "Lunch" });
    assert.deepEqual(served(), [{ ...served()[0], name: "send_message", arguments: { to: ["ann@example.com"], subject: "Lunch", body: "Friday?" } }]);
    assert.equal(restWrites().length, 0);
  });
  for (const [name, reply] of Object.entries({
    "a server error": new Reply(500),
    "a rate limit": new Reply(429),
    "a dropped connection": new Reply(0),
    "a page instead of an answer": new Reply(200, "<html>", "text/html"),
    "an empty answer": new Reply(200, "{}"),
    "an answer to another request": new Reply(200, JSON.stringify(result(99, {}))),
  }))
    test(`${name} to the question keeps the Gmail API`, async () => {
      await open([own], {}, () => reply);
      await ok("send", mail);
      assert.equal(served().length, 0);
      assert.equal(restWrites().length, 1);
    });
  test("a project without the Gmail MCP API keeps the Gmail API, without an error", async () => {
    await open([own], {}, () => apiOff);
    assert.deepEqual(await ok("search", { query: "x" }), { threads: [], errors: [] });
    await ok("send", mail);
    await ok("modify", { threadIds: ["t1"], archive: true });
    assert.equal(served().length, 0);
    assert.equal(restWrites().length, 2);
  });
  test("an address on two own clients counts once", async () => {
    let ended = false;
    await open([own, { id: "acc_own_2", token: "own-token-2" }], {}, (tool, body, request) =>
      bearer(request) === "own-token-2" ? result(body.id, answers[tool]?.(body.params.arguments) ?? {}) : ended ? new Reply(401) : undefined,
    );
    const found = await ok("search", { query: "lunch" });
    assert.equal(found.threads.length, 1);
    assert.deepEqual(found.notes, ["own@example.com is connected 2 times. This used the connection acc_own."]);
    await ok("send", mail);
    assert.equal(served().filter(({ name }) => name === "send_message").length, 1);
    // When the sign-in of the one in use ends, that call says so and the next one uses the other.
    ended = true;
    assert.match(await fails("send", mail), /Nothing was done.*sign-in has ended/);
    await ok("send", mail);
    assert.match((await ok("search", { query: "lunch" })).notes[0], /used the connection acc_own_2/);
    assert.equal(restWrites().length, 0);
  });
  test("an address connected both ways counts once, through Google's server", async () => {
    await open([{ ...shared, token: "shared-token" }, own]);
    host.answer((request) => (request.path.endsWith("/profile") ? { emailAddress: "own@example.com" } : google()(request)));
    const found = await ok("search", { query: "lunch" });
    assert.equal(found.threads.length, 1);
    await ok("send", { ...mail, account: "own@example.com" });
    assert.equal(restWrites().length, 0);
  });
});

describe("approval", () => {
  test("nothing is sent, either way, before Executor's approval", async () => {
    await open([own]);
    const called = await host.call("send", mail);
    assert.equal(called.ok ? "ok" : called.error._tag, "HostToolApprovalRequired");
    assert.equal(host.requests.length, 0);
  });
  test("Google's question goes to the person, and the answer goes back with the same request", async () => {
    const asked: any[] = [];
    await open(
      [own],
      { elicit: (request) => (asked.push(request), { action: "accept", content: { approval_choice: "ALLOW_TOOL_ALWAYS" } }) },
      (tool, body) => (tool === "send_message" && body.params.inputResponses === undefined ? question(body.id) : undefined),
    );
    await ok("send", mail);
    assert.equal(asked.length, 1);
    assert.match(asked[0].message, /Google asks the person, for own@example.com: Confirm Send\n\nSend \*\*Lunch\*\* to ann@example.com/);
    const [first, second] = served().filter(({ name }) => name === "send_message");
    assert.deepEqual(second.arguments, first.arguments);
    assert.equal(second.requestState, "state-1");
    assert.deepEqual(second.inputResponses, { approval_choice: { action: "accept", content: { approval_choice: "ALLOW_TOOL_ALWAYS" } } });
  });
  for (const [name, elicit] of Object.entries({
    "chooses Don't allow": () => ({ action: "accept", content: { approval_choice: "DENY_ONCE" } }),
    declines: () => ({ action: "decline" }),
    "closes the question": () => ({ action: "cancel" }),
  }))
    test(`nothing is sent when the person ${name}`, async () => {
      await open([own], { elicit }, (tool, body) => (tool === "send_message" ? question(body.id) : undefined));
      assert.match(await fails("send", mail), /Nothing was done.*declined/);
      assert.equal(served().filter(({ name: tool }) => tool === "send_message").length, 1);
      assert.equal(restWrites().length, 0);
    });
  test("nothing is sent when nobody can be asked", async () => {
    await open([own], {}, (tool, body) => (tool === "send_message" ? question(body.id) : undefined));
    assert.match(await fails("send", mail), /Nothing was done.*could not be shown/);
    assert.equal(served().filter(({ name }) => name === "send_message").length, 1);
    assert.equal(restWrites().length, 0);
  });
});

describe("a send that went to Google's server is never repeated", () => {
  for (const [name, reply, says] of [
    ["a dropped connection", new Reply(0), /may or may not have happened/],
    ["a server error", new Reply(503), /may or may not have happened/],
    ["an unreadable answer", new Reply(200, "oops"), /may or may not have happened/],
    ["a request Google stopped waiting for", new Reply(408), /may or may not have happened/],
    ["a refused account", new Reply(403), /Nothing was done/],
    ["an ended sign-in", new Reply(401), /Nothing was done.*Reconnect/],
    ["an invalid request", new Reply(400), /Google answered 400/],
  ] as const)
    test(`after ${name}`, async () => {
      await open([own], {}, (tool) => (tool === "send_message" ? reply : undefined));
      assert.match(await fails("send", mail), says);
      assert.equal(served().filter(({ name: tool }) => tool === "send_message").length, 1);
      assert.equal(restWrites().length, 0);
    });
  test("after a failure Google does not explain", async () => {
    await open([own], {}, (tool, body) =>
      tool === "send_message" ? { jsonrpc: "2.0", id: body.id, result: { isError: true, content: [{ type: "text", text: "Something went wrong" }] } } : undefined,
    );
    assert.match(await fails("send", mail), /may or may not have happened/);
    assert.equal(served().filter(({ name }) => name === "send_message").length, 1);
    assert.equal(restWrites().length, 0);
  });
});

describe("the tools through Google's server", () => {
  test("reads return the same fields, and say what is left out", async () => {
    await open([own], {}, (tool, body) =>
      tool === "search_threads"
        ? result(body.id, { ...answers.search_threads!({}), omittedContent: { omittedReasonCounts: [{ omittedCount: 2, reason: "DATA_PROTECTION_POLICY" }] } })
        : undefined,
    );
    const found = await ok("search", { query: "lunch" });
    assert.deepEqual(found.threads, [
      {
        account: "own@example.com",
        messageId: "m1",
        threadId: "t1",
        from: "ann@example.com",
        to: "own@example.com, bob@example.com",
        subject: "Lunch",
        date: "2026-12-01T10:00:00.000Z",
        snippet: "Friday?",
        unread: true,
        labels: ["INBOX", "Friends"],
        messageCount: 1,
      },
    ]);
    assert.deepEqual(found.notes, ["Google left 2 result(s) out for own@example.com: data protection policy."]);
    const thread = await ok("readThread", { threadId: "t1" });
    assert.equal(thread.messages[0].body, "Friday?");
    assert.match(thread.messages[0].attachmentsNote, /cannot open them/);
    assert.match(thread.note, /left some of this thread out/);
    const labels = await ok("labels", {});
    assert.equal(labels.labels[1].name, "Friends");
    assert.deepEqual([labels.labels[1].unreadThreads, labels.labels[1].threads], [2, 7]);
    assert.equal((await ok("drafts", {})).drafts[0].subject, "Plan");
    assert.equal((await ok("readMessage", { messageId: "m1" })).cc, "cat@example.com");
  });
  test("a search reads on until it has what was asked for", async () => {
    await open([own], {}, (tool, body) => {
      if (tool !== "search_threads") return undefined;
      const { pageSize, pageToken } = body.params.arguments;
      const from = Number(pageToken ?? 0);
      return result(body.id, { threads: Array.from({ length: pageSize }, (_, i) => ({ id: `t${from + i}`, messages: [{ ...ann, id: `m${from + i}` }] })), nextPageToken: String(from + pageSize) });
    });
    assert.equal((await ok("search", { query: "x", max: 70 })).threads.length, 70);
  });
  test("a reply lets Google choose the recipients and reports where it went", async () => {
    await open([own]);
    const sent = await ok("send", { replyToMessageId: "m1", body: "Yes" });
    assert.deepEqual(served().find(({ name }) => name === "reply").arguments, { messageId: "m1", body: "Yes", replyAll: false });
    assert.deepEqual(sent.to, ann.toRecipients);
  });
  test("a reply-all with its own cc keeps the other recipients", async () => {
    await open([own]);
    await ok("send", { replyToMessageId: "m1", body: "Yes", replyAll: true, cc: ["dan@example.com"] });
    assert.deepEqual(served().find(({ name }) => name === "reply").arguments.cc, ["dan@example.com", "bob@example.com", "cat@example.com"]);
  });
  test("modify labels, archives and trashes threads", async () => {
    await open([own]);
    const changed = await ok("modify", { threadIds: ["t1"], archive: true, starred: true, addLabels: ["friends"], trash: true });
    assert.deepEqual(
      served().filter(({ name }) => /thread$/.test(name)).map(({ name, arguments: args }) => [name, args]),
      [["trash_thread", { threadId: "t1" }], ["label_thread", { threadId: "t1", labelIds: ["Label_1", "STARRED"] }], ["unlabel_thread", { threadId: "t1", labelIds: ["INBOX"] }]],
    );
    assert.deepEqual(changed, { account: "own@example.com", threads: 1, added: ["Label_1", "STARRED"], removed: ["INBOX"], trashed: true });
  });
  test("modify changes a thread named twice once", async () => {
    await open([own]);
    assert.equal((await ok("modify", { threadIds: ["t1", "t1"], archive: true })).threads, 1);
    assert.equal(served().filter(({ name }) => name === "unlabel_thread").length, 1);
  });
  for (const [name, reply, said] of [
    ["the person declines Google's question", undefined, /declined/],
    ["the daily limit is reached", dailyLimit, says.day],
  ] as const)
    test(`modify reports what is done and repeats nothing when ${name} at the second thread`, async () => {
      await open([own], { elicit: () => ({ action: "decline" }) }, (tool, body) =>
        tool === "trash_thread" && body.params.arguments.threadId === "t2" ? (reply ?? question(body.id)) : undefined,
      );
      const error = await fails("modify", { threadIds: ["t1", "t2", "t3"], trash: true });
      assert.match(error, said);
      assert.match(error, /these were changed and stay so: t1 moved to trash. Nothing after it was tried/);
      assert.deepEqual(served().filter(({ name: tool }) => tool === "trash_thread").map(({ arguments: args }) => args.threadId), ["t1", "t2"]);
      assert.equal(restWrites().length, 0);
    });
  test("modify that stops halfway says what changed and what did not", async () => {
    await open([own], {}, (tool, body) => (tool === "unlabel_thread" && body.params.arguments.threadId === "t2" ? new Reply(503) : undefined));
    const said = await fails("modify", { threadIds: ["t1", "t2", "t3"], archive: true, starred: true });
    assert.match(said, /Stopped at thread t2, which was to be cleared of INBOX.*may or may not have happened/);
    assert.match(said, /these were changed and stay so: t1 given STARRED; t1 cleared of INBOX; t2 given STARRED. Nothing after it was tried/);
    assert.equal(served().some(({ arguments: args }) => args.threadId === "t3"), false);
    assert.equal(restWrites().length, 0);
  });
  test("a draft is replaced whole or not at all", async () => {
    await open([own]);
    assert.match(await fails("updateDraft", { draftId: "d1", body: "New" }), /cannot empty a saved draft's to, subject/);
    assert.equal(served().some(({ name }) => name === "update_draft"), false);
    await ok("updateDraft", { draftId: "d1", ...mail });
    assert.equal(served().filter(({ name }) => name === "update_draft").length, 1);
  });
  for (const [tool, input] of [
    ["attachment", { messageId: "m1", attachmentId: "a1" }],
    ["deleteDraft", { draftId: "d1" }],
    ["send", { ...mail, from: "alias@example.com" }],
    ["sendDraft", { account: "own@example.com", draftId: "d1", from: "", sender: "", replyTo: "", to: "", cc: "", bcc: "", subject: "", format: "", body: "", attachments: [], version: "v" }],
  ] as const)
    test(`${tool} says plainly that Google's server cannot do it`, async () => {
      await open([own]);
      assert.match(await fails(tool, input), /Google's Gmail server for AI agents cannot .*so nothing was done.*only through that server/);
      assert.equal(restWrites().length, 0);
      assert.equal(host.requests.some((request) => request.path.includes("/attachments/")), false);
    });
});

const quota = (limit: string) =>
  JSON.stringify({ error: { code: 429, status: "RESOURCE_EXHAUSTED", message: `Quota exceeded for quota metric 'Requests' and limit '${limit}' of service 'gmailmcp.googleapis.com'` } });
const dailyLimit = new Reply(429, quota("Requests per day"));
/** Refusals as Google's server words them: the reason stands in the result, beside the HTTP status. */
const said = (text: string) => JSON.stringify({ id: "x", jsonrpc: "2.0", result: { content: [{ text, type: "text" }], isError: true, resultType: "complete" } });
const apiOff = new Reply(403, said("Gmail MCP API has not been used in project 1 before or it is disabled. Enable it by visiting https://console.developers.google.com then retry."));

const says = {
  day: /Nothing was done: the daily limit Google sets for this Google project is reached.*midnight Pacific time/,
  now: /Nothing was done: Google refused this for now because of a usage limit. Try again later/,
  unconfirmed: /may or may not have happened/,
};

describe("an account Google's server has accepted stays there", () => {
  const sends = () => served().filter(({ name }) => name === "send_message").length;
  for (const [name, reply, message] of [
    ["the daily limit", dailyLimit, says.day],
    ["the daily limit, as the Gmail API words it", new Reply(403, JSON.stringify({ error: { errors: [{ reason: "dailyLimitExceeded" }] } })), says.day],
    ["a limit per minute", new Reply(429, quota("Queries per minute per user")), says.now],
    ["a limit without a reason", new Reply(429), says.now],
    ["a server error", new Reply(500), says.unconfirmed],
    ["an outage", new Reply(0), says.unconfirmed],
    ["an unknown answer", new Reply(200, "<html>", "text/html"), says.unconfirmed],
  ] as const)
    test(`through ${name}, also after a restart, and works again afterwards`, async () => {
      const cache = memoryCache();
      let down = false;
      const over = (): Reply | undefined => (down ? reply : undefined);
      await open([own], { cache }, over);
      await ok("send", mail);
      down = true;
      assert.match(await fails("send", mail), message);
      assert.equal(sends(), 2);
      assert.equal(restWrites().length, 0);
        await open([own], { cache }, over);
      assert.match(await fails("send", mail), message);
      assert.equal(sends(), 1);
      down = false;
      await ok("send", mail);
      assert.equal(sends(), 2);
      assert.equal(restWrites().length, 0);
      assert.equal(host.requests.filter(toServer).map(rpc).filter(({ id }) => id === 1).length, 0, "it is not asked again");
    });
  test("through a limit reported inside a successful answer", async () => {
    let down = false;
    await open([own], {}, (_tool, body) =>
      down ? { jsonrpc: "2.0", id: body.id, result: { isError: true, content: [{ type: "text", text: "Quota exceeded: requests per day" }] } } : undefined,
    );
    await ok("send", mail);
    down = true;
    assert.match(await fails("send", mail), says.day);
    assert.match((await ok("search", { query: "x" })).errors[0].message, says.day);
    assert.equal(restWrites().length, 0);
  });
  test("until its project's Gmail MCP API is turned off: a send then does nothing, and the next one takes the Gmail API", async () => {
    let off = false;
    await open([own], {}, () => (off ? apiOff : undefined));
    await ok("send", mail);
    off = true;
    assert.match(await fails("send", mail), /Nothing was done: the Gmail MCP API is turned off.*Try again/);
    assert.equal(restWrites().length, 0);
    await ok("send", mail);
    assert.equal(restWrites().length, 1);
    assert.equal(sends(), 2);
  });
  test("until its project's Gmail MCP API is turned off: a read goes on without an error", async () => {
    let off = false;
    await open([own], {}, () => (off ? apiOff : undefined));
    assert.equal((await ok("search", { query: "x" })).threads.length, 1);
    off = true;
    const found = await ok("search", { query: "x" });
    assert.deepEqual(found, { threads: [], errors: [] });
    assert.equal((await ok("readMessage", { messageId: "m1" })).messageId, "rest-1");
  });
  test("when Google starts refusing clients that are not marked: it says what to do, and falls back nowhere", async () => {
    let refused = false;
    await open([own], {}, () => (refused ? new Reply(403, said("This OAuth client is not allowed to use this server.")) : undefined));
    await ok("send", mail);
    refused = true;
    const says = /Nothing was done: Google's Gmail server for AI agents refused this account. It said: ..This OAuth client is not allowed.*Use this client for an AI-powered agent.*new client.*reconnect/;
    assert.match(await fails("send", mail), says);
    assert.match(await fails("send", mail), says);
    assert.match((await ok("search", { query: "x" })).errors[0].message.replaceAll('"', '""'), says);
    assert.equal(sends(), 3);
    assert.equal(restWrites().length, 0);
    assert.equal(host.requests.some((request) => request.path.endsWith("/threads")), false);
  });
  test("when its sign-in lacks a Gmail permission: it names what to tick", async () => {
    let lacking = false;
    await open([own], {}, () => (lacking ? new Reply(403, said("Request had insufficient authentication scopes.")) : undefined));
    await ok("send", mail);
    lacking = true;
    assert.match(await fails("send", mail), /missing a Gmail permission.*tick both Gmail permissions/);
    assert.equal(restWrites().length, 0);
    // The first use of such an account stops at its address already.
    await open([own], {}, () => new Reply(403, said("Request had insufficient authentication scopes.")));
    const answer = google(() => new Reply(403, said("Request had insufficient authentication scopes.")));
    host.answer((request) => (toServer(request) ? answer(request) : new Reply(403)));
    assert.match(await fails("send", mail), /tick both Gmail permissions/);
  });
  test("until it is reconnected, on a client Google's server does not take", async () => {
    const cache = memoryCache();
    await open([own], { cache });
    await ok("send", mail);
    await open([{ ...own, token: "unmarked-token", generation: 2 }], { cache });
    await ok("send", mail);
    assert.equal(sends(), 0);
    assert.equal(restWrites().length, 1);
  });
  test("after an app update that finds the daily limit reached", async () => {
    await open([own], {}, () => dailyLimit);
    assert.match(await fails("send", mail), says.day);
    assert.equal(restWrites().length, 0);
    host.answer(google());
    await ok("send", mail);
    assert.equal(sends(), 2);
    assert.equal(restWrites().length, 0);
  });
  test("a send whose outcome is unknown on one way is never tried on the other", async () => {
    // The gap after an app update: Google's server is down for the first question, so the send takes the Gmail API.
    await open([own], {}, () => new Reply(0));
    host.answer((request) => (toServer(request) || request.method === "POST" ? new Reply(0) : google()(request)));
    assert.match(await fails("send", mail), /may or may not|did not confirm|search Sent/);
    assert.equal(restWrites().length, 1);
    assert.equal(sends(), 0);
    // The other way round: accepted, then the connection ends during the send.
    let down = false;
    await open([own], {}, () => (down ? new Reply(0) : undefined));
    await ok("search", { query: "x" });
    down = true;
    assert.match(await fails("send", mail), says.unconfirmed);
    assert.equal(sends(), 1);
    assert.equal(restWrites().length, 0);
  });
  test("an account it never accepted keeps the Gmail API through an outage", async () => {
    let down = false;
    await open([unmarked], {}, () => (down ? new Reply(500) : undefined));
    await ok("send", mail);
    down = true;
    await ok("send", mail);
    assert.equal(sends(), 0);
    assert.equal(restWrites().length, 2);
  });
});

describe("requests Google counts", () => {
  const names = () => served().map(({ name }) => name);
  test("a search reads the labels only when a message carries one of the person's own, and keeps them", async () => {
    await open([own]);
    await ok("search", { query: "a" });
    await ok("search", { query: "b" });
    await ok("readThread", { threadId: "t1" });
    assert.deepEqual(names(), ["search_threads", "list_labels", "search_threads", "get_thread"]);
    host.answer(google((tool, body) => (tool === "search_threads" ? result(body.id, { threads: [{ id: "t1", messages: [{ ...ann, labelIds: ["INBOX", "CATEGORY_SOCIAL"] }] }] }) : undefined)));
    assert.deepEqual((await ok("search", { query: "c" })).threads[0].labels, ["INBOX", "CATEGORY_SOCIAL"]);
    assert.equal(names().filter((name) => name === "list_labels").length, 1);
  });
  test("a label it does not know yet is read again", async () => {
    let labels = answers.list_labels!({}) as { labels: object[] };
    await open([own], {}, (tool, body) =>
      tool === "list_labels" ? result(body.id, labels) : tool === "get_message" ? result(body.id, { ...ann, labelIds: [`Label_${labels.labels.length - 1}`] }) : undefined,
    );
    assert.deepEqual((await ok("readMessage", { messageId: "m1" })).labels, ["Friends"]);
    labels = { labels: [...labels.labels, { labelId: "Label_2", name: "Trips" }] };
    assert.deepEqual((await ok("readMessage", { messageId: "m1" })).labels, ["Trips"]);
  });
});

describe("Google's refusals in words", () => {
  const words = (text: string) => (_tool: string, body: any) => ({ ...JSON.parse(said(text)), id: body.id });
  test("a wrong ID says that the mail was not found", async () => {
    await open([own], {}, (tool, body) => (tool === "list_labels" ? undefined : words("Requested entity was not found.")(tool, body)));
    assert.match(await fails("readThread", { threadId: "t404" }), /No such mail, conversation, draft or label/);
    await open([own], {}, (tool, body) => (tool === "list_labels" ? undefined : words("Invalid id value")(tool, body)));
    assert.match(await fails("readMessage", { messageId: "nonsense" }), /No such mail, conversation, draft or label/);
  });
  test("an internal error leaves a send unconfirmed", async () => {
    await open([own], {}, (tool, body) => (tool === "send_message" ? words("Internal error encountered.")(tool, body) : undefined));
    assert.match(await fails("send", mail), /may or may not have happened/);
    assert.equal(restWrites().length, 0);
  });
});

describe("when the Gmail API refuses direct calls", () => {
  const refuses = (request: Recorded) => (toServer(request) ? google((tool, body) => (tool === "search_threads" ? result(body.id, { threads: [{ id: "t1", messages: [
    { ...ann, sender: "alias@example.com", labelIds: ["SENT"] },
    { ...ann, id: "m2", sender: "own@example.com", labelIds: ["SENT"] },
    { ...ann, id: "m3", sender: "own@example.com", labelIds: ["SENT"] },
    { ...ann, id: "m4", sender: "ann@example.com" },
    { ...ann, id: "m5", sender: "ann@example.com" },
    { ...ann, id: "m6", sender: "ann@example.com" },
  ] }] }) : undefined))(request) : new Reply(403));
  test("an account on Google's server keeps working, under its own address", async () => {
    await open([own]);
    host.answer(refuses);
    assert.equal((await ok("send", mail)).account, "own@example.com");
  });
  test("a shared account fails with Google's refusal, and its token stays away from the server", async () => {
    await open([shared]);
    host.answer(refuses);
    assert.match(await fails("send", mail), /403|did not accept|refused/);
    assert.equal(host.requests.filter(toServer).length, 0);
  });
});

describe("the complete Gmail API", () => {
  const api = async (operation: string) => (await host.tools()).map(({ name }) => name).find((name) => name.startsWith("api.") && name.endsWith(`.${operation}`))!;
  test("label and filter operations go to Google's server; others are refused with the reason", async () => {
    await open([own]);
    const path = { userId: "me" };
    await ok(await api("gmailUsersLabelsCreate"), { accountId: own.id, input: { path, body: { name: "Trips" } } });
    await ok(await api("gmailUsersSettingsFiltersCreate"), { accountId: own.id, input: { path, body: { criteria: { from: "a@example.com", query: "x", negatedQuery: "y" }, action: { addLabelIds: ["Label_1"] } } } });
    assert.deepEqual(served().map(({ name, arguments: args }) => [name, args]), [
      ["create_label", { displayName: "Trips" }],
      ["create_filter", { criteria: { from: "a@example.com", query: "x -{y}" }, action: { addLabelIds: ["Label_1"] } }],
    ]);
    assert.match(await fails(await api("gmailUsersSettingsUpdateVacation"), { accountId: own.id, input: { path, body: { enableAutoReply: true } } }), /cannot do this Gmail API operation/);
    assert.equal(restWrites().length, 0);
  });
  test("an unconfirmed change through it says so too", async () => {
    await open([own], {}, (tool) => (tool === "create_label" ? new Reply(0) : undefined));
    assert.match(await fails(await api("gmailUsersLabelsCreate"), { accountId: own.id, input: { path: { userId: "me" }, body: { name: "Trips" } } }), /may or may not have happened/);
    assert.equal(served().length, 1);
    assert.equal(restWrites().length, 0);
  });
  test("a shared account keeps all of it", async () => {
    await open([shared]);
    await ok(await api("gmailUsersSettingsUpdateVacation"), { accountId: shared.id, input: { path: { userId: "me" }, body: { enableAutoReply: true } } });
    assert.equal(restWrites().length, 1);
    assert.equal(host.requests.filter(toServer).length, 0);
  });
});
