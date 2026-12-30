const names = ["ts", "thread_ts", "timestamp", "message_ts"];
/** Methods whose message time is checked as text before a request is built: see message-times.ts. */
const checked = new Set([
  "chat.delete",
  "chat.update",
  "chat.unfurl",
  "chat.postMessage",
  "chat.postEphemeral",
  "chat.scheduleMessage",
  "conversations.mark",
  "files.upload",
  "pins.add",
  "pins.remove",
  "reactions.add",
  "reactions.remove",
  "stars.add",
  "stars.remove",
]);
const exact = /^\d{10}\.\d{6}$/;

/**
 * A message's time is its ID, always with six decimals. `apps` before 0.0.1-beta.168 reads form
 * text as a number, which drops final zeros, so `1712345678.123450` would name no message. These
 * methods accept only text with all six decimals, so a shorter time can only be that text without
 * its zeros, and adding them back is exact. A lookup also takes a number, whose lost zeros cannot
 * be told from a wrong time, so a short time there is refused rather than guessed.
 */
export const exactMessageTimes =
  (fetch: typeof globalThis.fetch): typeof globalThis.fetch =>
  async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    for (const name of names) {
      const time = url.searchParams.get(name);
      if (time !== null && time !== "" && !exact.test(time)) return refused(name);
    }
    const form = request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded");
    if (!form || !checked.has(url.pathname.replace(/^\/api\//, ""))) return fetch(request);
    const text = await request.clone().text();
    const body = text
      .split("&")
      .map((field) => {
        const [name, time] = field.split("=");
        if (name === undefined || time === undefined || !names.includes(name)) return field;
        const [, seconds, decimals = ""] = /^(\d{10})(?:\.(\d{1,6}))?$/.exec(time) ?? [];
        return seconds === undefined ? field : `${name}=${seconds}.${decimals.padEnd(6, "0")}`;
      })
      .join("&");
    if (body === text) return fetch(request);
    return fetch(new Request(request, { body }));
  };

/** Answered in Slack's own shape, so the caller sees the reason. Nothing is sent. */
const refused = (name: string) =>
  Response.json({
    ok: false,
    error: "message_time_not_exact",
    detail: `Nothing was sent to Slack. ${name} must have all six decimals, and a number loses its final zeros. Send it as text exactly as Slack gave it, such as "1712345678.123450".`,
  });
