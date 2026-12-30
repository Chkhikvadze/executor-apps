# DirectIQ

Email marketing with DirectIQ: contacts, lists, segments, tags and custom fields; campaigns with scheduling, tests and reports; templates; senders and sending domains; transactional email; suppression lists; and webhooks. 96 tools, 21 of them for features DirectIQ hasn't released yet (see Known gaps).

The tools were not tried with a DirectIQ account. The tool list comes from DirectIQ's server, which shows it without a key.

**Interface:** DirectIQ's official remote MCP server, `https://mcp.directiq.com/mcp`, documented at https://github.com/directiq/mcp.

**Auth:** API key. In DirectIQ, go to Settings → API Keys and copy a key or generate a new one. It is sent only in the `x-api-key` header, to `mcp.directiq.com` and, for the account check, to `api.directiq.com`. The key has the full permissions of your DirectIQ account. DirectIQ says OAuth is planned.

**Health check:** `GET https://api.directiq.com/v2/senders`. The MCP server connects with any key and refuses a wrong one only when a tool runs, so the check asks the API instead.

**Approvals:** every tool that DirectIQ doesn't mark as read-only asks for approval, including sending email, scheduling campaigns, publishing pages and flows, and deleting. That is 55 of the 96 tools.

**Known gaps:** [DirectIQ says](https://github.com/directiq/mcp/blob/main/docs/troubleshooting.md) that automation flows, landing pages, subscription forms, surveys and excluded domains are not released yet. Until they are, their 21 tools answer that the endpoint is not available. They start working without an update to this app.

**Icon:** the envelope mark from DirectIQ's official logo (https://directiq.com/directiq-logo.svg), mark paths only.
