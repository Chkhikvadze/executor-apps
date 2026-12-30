# Logo.dev

Brand lookups for Logo.dev: fetch a brand profile, logo or brandmark as JSON by domain, ticker, ISIN, crypto symbol, name or ID, identify the merchant behind a card-statement descriptor, search brands by name, flag wrong brand data, read the account's plan and credit balances, and manage brand subscriptions and webhook endpoints.

**Interface:** OpenAPI, from Logo.dev's official document at https://www.logo.dev/docs/openapi.json, restricted to the `api.logo.dev` JSON API (`/v2/...`).

**Auth:** API key (secret). Create a secret key (`sk_...`) at https://www.logo.dev/dashboard/api-keys. It is sent as `Authorization: Bearer`. The JSON API has no OAuth. The health check calls `GET /v2/account`, which is not billed.

**Known gaps:** the image CDN operations (`img.logo.dev`, publishable `pk_` key in a query parameter, image responses) are on another host, need a different key and are skipped. Image URLs can still be built from the `logo_url` fields the JSON API returns.
