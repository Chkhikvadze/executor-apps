# UNIQLO

Prices and online stock for UNIQLO products in its UK and EU web shops: every colour and size of a product with its base and promo price, currency and stock status, in one store or compared across stores. Covers 27 stores: the UK, France, Germany, Spain, Italy, the Netherlands, Belgium (French and Dutch), Sweden, Denmark, and 17 more EU countries under `eu-<country>`.

Interface: two hand-written tools over the API UNIQLO's own web shops call, `https://www.uniqlo.com/<store>/api/commerce/v5/<language>/products/<code>-000/price-groups/<group>/l2s`. UNIQLO publishes no documentation or OpenAPI document for it, so this is an unofficial use of a public endpoint and may change without notice. Each request sends the shop's client ID (`x-fr-clientid: uq.<country>.web-spa`), without which the API refuses the call, and a browser User-Agent, without which UNIQLO's edge drops the connection.

Auth: none. The API is public, so the app declares no account and nothing is connected.

Known gaps: read-only; no search by name, so a product is found by its code (such as E465185, shown in product page URLs). Stock is online stock only, not stores, and UNIQLO caps the reported quantity at 11. A product with no second price group answers 404, which the tools report as `noGroup` rather than an error. Other UNIQLO regions (US, Asia) use different APIs and are not covered.
