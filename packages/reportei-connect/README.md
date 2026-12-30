# Reportei Connect

Connect your clients' social media, ads and analytics accounts, then read metrics, publish posts and manage ads for each client, through Reportei Connect's official remote MCP server at `https://connect.reportei.com/mcp/v1` (docs: https://developers.reportei.com/en/connect/mcp). Tools are whatever the server exposes; tools that are not read-only require approval.

## Auth

- OAuth (`oauth2`): discovered from the server's metadata, with dynamic client registration and PKCE. No OAuth app of your own is needed.
- API key (`secrets`): create an account at https://app.connect.reportei.com and copy its API key at https://app.connect.reportei.com/api-keys. Sent as `Authorization: Bearer <key>`. An API key gives full access to the account. Only OAuth is limited: it leaves out the `credentials:reveal` permission, which can hand out the API key and customer tokens.

## Gaps

- The REST API (`https://connect.reportei.com/openapi.json`) is not wrapped here: most of its operations also need a per-client token, which the MCP server handles by itself.
- Ads are always created paused. Turning one on or raising its budget takes two calls to `connect_activate_ads`: the first returns the summary and a code, the second confirms it.
