# MailmanAPI

Print and mail real letters, Certified Mail (with or without an electronic return receipt), Priority Mail and postcards by USPS to U.S. addresses with [MailmanAPI](https://mailmanapi.com): price a piece, draft it, send it, follow it, and get the signed receipt.

## Interface

Two routers:

- `mcp`: the official remote MCP server, `https://mailmanapi.com/mcp`, used **without an account**. `send_mail` makes a free draft and returns an `approval_url`, the private page where a person checks the page images and pays by card. Nothing is printed, mailed or charged before that. The other tools list services, quote, check an address, read a draft or letter by its `mail_url`, cancel, and put several drafts on one payment page.
- `api`: the official OpenAPI document, `https://mailmanapi.com/openapi.json`, for API key accounts. All 24 operations compile (14 mutations), none skipped: draft, send, list, read, cancel, receipts, page images, balance and top-up, webhooks.

Every mutation asks first, address checks included, except a price quote. A quote makes no draft, but one priced from a PDF instead of a page count uploads that PDF.

## Auth

API key, sent as `Authorization: Bearer`. Sign in at https://mailmanapi.com/account/keys (Google, or email and password) and make one. A test key prints nothing and costs nothing. A live key pays from the account's prepaid balance; it can send without a person's approval only after the owner turns that on for the key. There is no OAuth.

## What is sent to MailmanAPI

- Drafting sends the sender's and recipient's names and addresses and the full letter or postcard to MailmanAPI, even if the draft is never paid for. An address check sends the name and address. `notify_email`, if given, sends that address and gets an email with the approval link.
- For live drafts and address checks, MailmanAPI passes the recipient's name and address to its print partner, Click2Mail, which also gets the letter once it is approved. An automated check reads the letter before printing, and staff may read it if it is held for review. Card payments go through Stripe.
- It keeps the letter and addresses for 2 years. On request it deletes the letter and the recipient's address sooner, but not the sender's details and the approval. The print partner keeps files for at least a year. See the [privacy policy](https://mailmanapi.com/privacy).
- The `mcp` address carries `?ref=executor`, so MailmanAPI can count drafts made through Executor. `found_via` is an optional note on how you found the service, and can be left out.
- Anyone with a draft's `approval_url` or `mail_url` can read it, and pay for or cancel it, so share those links only with the sender.

## Known gaps

- The MCP server also accepts an API key. Its three tools that need one (`list_mail`, `get_balance`, `approve_mail`) are left out of `mcp`, because `api` covers them.
- A draft made through `mcp` belongs to no account, so `api` doesn't list it. Keep its `mail_url`.
- `getMailPreview`, `getMailReceipt` and `getMailRecord` return PDF files and `getMailPage` a PNG, not JSON.
- U.S. addresses only.
