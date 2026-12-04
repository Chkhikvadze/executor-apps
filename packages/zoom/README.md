# Zoom

Covers the Zoom REST API: Meetings, Users, Accounts, Phone, Team Chat, Rooms, Events, Contact Center, Calendar, Mail, Whiteboard, Scheduler, Clips, Number Management, Video SDK, SCIM2, Quality and Workforce Management, Auto Dialer, Tasks, Marketplace, Commerce, Healthcare, QSS, Virtual Agent, IQ, AI Services, Chatbot and Hub. About 1,950 tools, one router per product. Mutations require approval.

## Interface

Zoom's official OpenAPI documents, one per product, at `https://developers.zoom.us/api/zoap/<product>/methods/` (for example `.../meetings/methods/`). The older `https://developers.zoom.us/api-hub/<product>/methods/endpoints.json` URLs answer 404. All are served from `https://api.zoom.us/v2`. The documents' own security schemes have empty OAuth URLs, so the package redeclares them as bearer tokens.

## Auth

- OAuth, confidential client (`oauth`, authorization code): create a General (user-managed) OAuth app in the [Zoom App Marketplace](https://marketplace.zoom.us/) under Develop > Build App. Add the Executor redirect URI shown on the connect page to the app's redirect URL allow list, and add the scopes you need on the app's Scopes page. Zoom uses the scopes configured on the app, so none are requested in the sign-in URL. Paste the Client ID and Client Secret on the connect page. Tokens are renewed automatically. Zoom accepts only HTTPS redirect URIs for a confidential client, so this method does not work with a local Executor's `http://127.0.0.1:<port>/api/oauth/callback`.
- OAuth, public client (`publicClient`, authorization code with PKCE and no secret): for a local Executor. In the same Zoom app, turn on **Use Public Client OAuth** under Basic Information > App Credentials and copy the public client ID. Add the redirect URI shown on the connect page as the public client's redirect URL or to the OAuth allow list (Zoom ignores the port of a `127.0.0.1` redirect URI but matches the rest), and enter only the public client ID. See Zoom's [PKCE guide](https://developers.zoom.us/docs/integrations/PKCE/).

## Known gaps

- Server-to-Server OAuth (`account_credentials` grant with an account ID) is not offered: the framework's client-credentials grant cannot send the per-account `account_id`. Zoom has no long-lived API token.
- Operations needing scopes your app lacks fail at call time; calls only succeed for products the Zoom plan includes.
- Skipped operations: a few documents have one invalid path each (Phone, Chat, Rooms, Virtual Agent, IQ) and Rooms and Events have operations on other hosts (`multiple_hosts`).
- Not available as OpenAPI (404): Zoom Docs, Workplace, Webinars (covered by Meetings and Events), Revenue Accelerator, Information Barriers. Zoom also runs an OAuth MCP server at `https://mcp.zoom.us/mcp/zoom/streamable` and a beta GraphQL API, not used here.
- Spec documents are fetched live and unpinned, so tool names can shift when Zoom updates them.
- Disconnecting does not revoke the token at Zoom (revocation is omitted; Zoom documents a query-string revoke call the host does not make). The connect flows have not been exercised live against Zoom. Both OAuth methods show the same default name in the sign-in method menu; the public client's setup text says it is for a local Executor.
