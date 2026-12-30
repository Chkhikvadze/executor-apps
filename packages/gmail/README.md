# Gmail

Messages, threads, drafts, labels, history, filters, forwarding addresses, send-as aliases, delegates and settings for a Gmail account, as 84 tools generated from the Gmail API. Every mutation asks for approval.

## Curated tools

The top-level tools are shaped for agents, after [gogcli](https://github.com/openclaw/gogcli)'s typed tool set: `search` (Gmail search syntax, returning thread summaries with sender, subject, date and snippet), `readThread`, `readMessage` and `attachment` (decoded text instead of MIME), `labels` (with unread counts), `send` and `draft` (plain fields; replies keep the thread, subject and references, with reply-all), `drafts`, `readDraft`, `updateDraft`, `sendDraft` and `deleteDraft` (list and read saved drafts, then rewrite, send or permanently delete one; `sendDraft` sends only a draft whose whole content, addresses and attachments its approval can show, refuses any other, and sends nothing if the draft changed since it was read), and `modify` (archive, read, star, trash and labels by name). Reads span every linked account at once unless `account` names one; writes need `account` only when several accounts are linked, and ask for approval. Results name the account they came from by its address, read from the Gmail profile and cached for a day. Their code is `tools/`, copied from `shared/google-tools` by `node scripts/google-vendor.ts`, which also gives the same tools to the all-in-one `google` package. The generated tools described below are under `api`, each taking an `accountId`.

## Interface

OpenAPI, vendored as `gmail-openapi.json`. Google publishes the Gmail API only as a Discovery document, so `discovery-to-openapi.mjs` (derived from `google-drive`'s converter, with Gmail's settings) converts Google's own document (`https://gmail.googleapis.com/$discovery/rest?version=v1`, **revision 20261109**) into OpenAPI 3. The output is checked in so any upstream change shows up in review. To refresh: `curl -s 'https://gmail.googleapis.com/$discovery/rest?version=v1' -o /tmp/g.json && node packages/gmail/discovery-to-openapi.mjs /tmp/g.json > packages/gmail/gmail-openapi.json`, update the revision here and in `openapi.ts`, then run `node scripts/google-vendor.ts`. The output is sorted, because Google returns the document's keys in a different order on each fetch. Every operation keeps Google's standard query parameters (`fields`, `quotaUser`, `prettyPrint` and the rest) except the credential ones (`access_token`, `oauth_token`, `key`): the account supplies credentials, and a value given as a tool argument would land in the request URL and the approval prompt. Request bodies are optional, as before, except for the six methods that take a whole message. Every operation is tagged with its Discovery resource, so the tools stay under `users` as before, and carries a plain bearer requirement.

APIs.guru's conversion, used before, is no longer used: it turned the six methods that take a whole message (`drafts.create`, `drafts.update`, `drafts.send`, `messages.send`, `messages.insert`, `messages.import`) into `message/*` uploads sent to the JSON path, so none of them could succeed. Here those methods take JSON with a base64url `raw` message, which carries the whole message; a reply also sets `threadId` there. Five of them also have a `<method>Media` operation: a simple upload (`uploadType=media`) of the base64-encoded RFC 822 message to its `/upload/gmail/v1/...` path. `drafts.send` has none, because a simple upload cannot say which draft to send; to replace a draft's message and send it, call `gmailUsersDraftsUpdateMedia` with its id and then `gmailUsersDraftsSend`.

## Google's own Gmail server

Google runs a [Gmail MCP server for AI agents](https://developers.google.com/workspace/gmail/api/guides/configure-mcp-server) (`https://gmailmcp.googleapis.com/mcp/v1`). It serves accounts whose OAuth client belongs to a Google project with the **Gmail MCP API** turned on. Google asks that such a client is also marked **Use this client for an AI-powered agent**. When tried in December 2026 it took unmarked clients too; that may change.

`route.ts` decides per account:

- Accounts on Executor's shared Google client use the Gmail API and are never sent to that server. Executor supplies ready-made sign-in headers (`account.headers()`) for those accounts only. That holds as long as this provider declares no `request`, so do not add one.
- For every other account the app asks Google's server for the labels. Only a well-formed success sends the account's calls there. Anything else, such as the API being turned off, keeps the Gmail API without an error, and the app asks again after a minute.
- Once the server has accepted an account, it stays there through usage limits, outages, refusals and unclear answers, and is not asked again. Only an ended sign-in, turning the Gmail MCP API off in its Google project, or a reconnect ends that. When the API is turned off, a read goes on with the Gmail API at once; a write does nothing, says so, and works on the next try.
- The app's cache remembers an accepted account for a week after its last use, and through restarts. A new version of the app starts with an empty cache and asks once; a reached daily limit counts as a yes then, because only a Google project that already uses the server can reach it.
- The gap that leaves: if Google's server does not answer at the first call after an app update, or after a week without use, the account uses the Gmail API until the server answers again. A send still needs approval, and one whose outcome is unknown is never tried the other way.

If the server later refuses an accepted account, for example because its client is not marked, the tools say what to change and do not fall back to the Gmail API.

An account connected before this app listed the server's address keeps the Gmail API until it is reconnected. An address connected more than once is one mailbox: once the server serves one of its connections, the tools use only that one, and searches say which. If its sign-in ends, the next call uses another connection.

`server.ts` gives the curated tools the same results through that server. Executor's approval comes first, as for every write. Google may then ask its own question, which goes to the person and is never answered for them; choosing "Always allow" there, where Google offers it, leaves only Executor's. Once a change has gone to Google's server it is never sent again, there or on the Gmail API, and an unconfirmed one says how to check.

Google's server cannot open attachments, send a saved draft exactly as approved, delete drafts, send from another address, or change vacation replies, forwarding and other settings. The tools say so and do nothing; they never fall back to the Gmail API for them. Google also [limits it](https://developers.google.com/workspace/gmail/api/reference/quota) to 5,000 requests a day for a Google project, in which a search or a list of drafts counts as 10. A sync that reads mails one by one will probably reach that and stop until midnight Pacific time; the tools then say so. Of the complete API under `api`, listing, creating and changing labels and listing and creating filters go to Google's server. The exchange of Google's questions follows [UsefulSoftwareCo/executor#2759](https://github.com/UsefulSoftwareCo/executor/pull/2759) by Stefan Beyer.

The address of an account comes from its Gmail profile. If the Gmail API refuses that, it is the address most of the account's latest sent mail came from.

## Auth

OAuth 2.0 only; Gmail does not accept API keys for mailbox data. Create an OAuth client in the Google Cloud console (Google Auth Platform > Clients, type "Web application"), enable the Gmail API for the project, and add the Executor redirect URI (shown on the connect page, `/api/oauth/callback` on the Executor origin) as an authorized redirect URI. Add the test users on the consent screen while the app is in testing. The connect page asks for the client ID and secret.

Scopes requested: `https://mail.google.com/` (full Gmail access, the scope Executor for Google is verified for; `gmail.modify` is not on its consent screen and makes Google show the unverified-app warning) and `gmail.settings.basic` (filters, signatures, vacation responder, send-as). Both are RESTRICTED scopes in Google's classification. Production use outside the project's test users needs restricted-scope OAuth verification plus an annual third-party security assessment. `gmail.settings.basic` is kept because the filter, signature, vacation and send-as tools are worth it; drop it from `index.ts` to reduce the verification burden to `https://mail.google.com/` alone (those settings tools then fail). Sign-in uses `access_type=offline` and `prompt=consent` so Google returns a refresh token.

## Known gaps

10 of the 84 tools are exposed but cannot succeed with the granted scopes:

- 3 need the restricted `https://mail.google.com/` scope (permanent delete): `messages.delete`, `messages.batchDelete`, `threads.delete`. Trash instead.
- 7 are administrative `gmail.settings.sharing` or service-account-only operations that need domain-wide delegation: `delegates.list/get/create/delete` (4), `forwardingAddresses.create/delete` (2), `settings.updateAutoForwarding` (1).
- The `settings.cse.*` tools only work on Workspace accounts with client-side encryption.
- Uploads (the `<method>Media` tools) are simple uploads only, so they are no help for large messages: the message travels inside the tool call, as it does for the JSON operations, and metadata such as `threadId` or `labelIds` needs the JSON operation. Multipart and resumable uploads are not exposed.
