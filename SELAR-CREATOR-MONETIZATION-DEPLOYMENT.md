# NT Studio Selar creator monetization — deployment notes

## Products and exact checkout slugs

- Subscription setup / buyer subscription R49: `52yw1q741Z` (one-time, 30-day access)
- Subscription setup / buyer subscription R99: `2t40405v19` (one-time, 30-day access)
- Subscription setup / buyer subscription R199: `91a049g874` (one-time, 30-day access)
- Paid post R20: `892a895b1o` (one-time)
- Paid post R50: `9k10e74b45` (one-time)
- Paid post R100: `1ij36944941` (one-time)
- Boost 1 day R50: `64j3347737` (one-time)
- Boost 3 days R120: `77971g7475` (one-time)
- Boost 7 days R250: `ta3117w103` (one-time)

The frontend stores the exact checkout URLs in `NT_SELAR_PRODUCTS`. The backend independently validates the product slug, ZAR amount, pending buyer email and pending NT checkout intent. The R49 slug's capital `Z` is preserved by the Selar relay normalizer.

## Required Selar sale notification relay

This backend uses the existing Selar **New Sale** → Zapier relay pattern. Configure a Zap with:

1. Trigger: Selar — New Sale.
2. Action: Webhooks by Zapier — POST.
3. URL: `https://backend-jhyd.onrender.com/api/creator/monetization/selar/webhook` (use the actual production API origin if it differs).
4. Header: `X-NT-Selar-Hook-Token: <the exact SELAR_ZAPIER_WEBHOOK_TOKEN stored in Render>`.
5. JSON body fields must map the Selar event's event name, payment status, order ID, buyer email, product slug or product URL, amount and currency. Do not omit buyer email, order ID, product identity, amount or currency.

Do not put the token in the frontend, source files, or a public document. The backend returns a pending status until this authenticated relay confirms a matching paid sale. A browser return from Selar is never proof of payment.

## Render configuration and deployment

- Keep the existing `SELAR_ZAPIER_WEBHOOK_TOKEN` Render secret. If it is not configured, set a long random value in Render and the matching Zapier action header.
- Deploy the complete backend project ZIP to the staging service first. Do not overwrite the production service until staging verification is complete.
- Deploy the updated `firestore.rules` to the intended Firebase project. The rules gate paid-post reads by verified unlock or unexpired creator subscription.
- The backend change does not require changing PayFast merchant settings or PayFast code.

## Payment behavior

- Subscription tiers are one-time purchases granting 30 days from the current access end (or now if expired); no recurring billing or auto-charge.
- Paid-post and subscription creator earnings use the existing creator settlement helper: 75% creator / 25% platform. NT Boost purchases activate promotion periods and do not credit creator Vault earnings.
- Selar event processing is idempotent by order ID. It validates the expected product slug, ZAR amount, buyer email and an unexpired pending checkout intent.
- Withdrawals are recorded as pending requests for manual payout; no payout is sent automatically.

## Validation boundary

The API version endpoint now includes `creator-selar-monetization-v1`. The project can be syntax-checked locally. A real Selar transaction, Zapier trigger, Render deployment, Firestore rule deployment, and Cloudinary media privacy behavior still require staging/provider credentials and must be tested in staging before production use.
