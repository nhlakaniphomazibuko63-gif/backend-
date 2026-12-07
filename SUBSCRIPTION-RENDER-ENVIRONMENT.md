# NT Subscription Checkout — Render configuration

The new subscription routes use the existing PayFast integration and do not alter the existing coin, Business Page, Boost, Vault, or PayFast merchant settings.

Set these additional Render environment variables before enabling plan checkout:

- `NT_PREMIUM_PRICE_RAND` — monthly (30-day) NT Premium price in ZAR; numeric, R10–R5,000.
- `NT_CREATOR_PRICE_RAND` — monthly (30-day) NT Creator price in ZAR; numeric, R10–R5,000.

The exact plan prices were not present in the supplied project source, so the code intentionally does not invent them. Until each variable is set, GET `/api/subscription-plans` returns that plan with `available: false` and a null price, and its Subscribe button is disabled with an explanation. Configure the agreed prices before making the plans purchasable.

The routes reuse existing `PAYFAST_MERCHANT_ID`, `PAYFAST_MERCHANT_KEY`, `PAYFAST_PASSPHRASE`, `PAYFAST_SANDBOX`, `PUBLIC_API_URL`, and `APP_ORIGIN` environment settings. Do not change existing merchant values. `PUBLIC_API_URL` must be the HTTPS Render API URL; `APP_ORIGIN` must be the HTTPS NT app origin.

PayFast ITN verifies the payment before the user's `subscription` entitlement is activated. The return URL alone does not activate a plan. Monthly periods are 30 days. PayFast checkout is a one-time monthly payment; cancellation disables future renewal and preserves access until the paid period expires.
