# HDFC SmartGateway HyperCheckout — Atomo integration

Status: preparation only. Payment initiation remains disabled until HDFC merchant onboarding, pricing, and order persistence are ready.

## Existing Atomo architecture

- Node.js + Express backend (`server.js`)
- Express API router (`routes/api.js`)
- EJS product and pre-booking views (`views/products/`)
- Shared pre-booking routes for Electron, Proton, and Neutron (`routes/pages.js`)

The integration should use one backend payment adapter for all three products.

## HDFC Web SDK flow

1. The browser submits the selected product and customer details to Atomo.
2. Atomo validates the product, quantity, customer details, and server-owned price.
3. Atomo creates and persists a unique internal order before contacting HDFC.
4. The backend calls HDFC/Juspay `orderSession.create()` and returns only the required payment-page response to the browser.
5. The browser opens the returned HyperCheckout payment link / SDK payload.
6. HDFC returns the customer to Atomo HTTPS return URL.
7. Atomo performs a server-to-server `order.status` lookup and checks the returned order ID, amount, currency, and status against the persisted order.
8. Only a verified `CHARGED` status marks the order paid. Pending, failed, cancelled, and unknown states must remain distinct.

Never trust a browser redirect or client-supplied amount as proof of payment.

## HDFC configuration

The initial configuration helper is in `lib/payments/hdfc/config.js`.

Set these variables in the server private `.env` file (never commit the real file or keys):

| Variable | Meaning |
| --- | --- |
| `HDFC_ENABLED` | Keep `false` until the complete flow is ready |
| `HDFC_ENV` | `sandbox` or `production` |
| `HDFC_MERCHANT_ID` | Merchant ID supplied by HDFC |
| `HDFC_PAYMENT_PAGE_CLIENT_ID` | Sandbox uses `hdfcmaster`; production value must come from HDFC |
| `HDFC_KEY_UUID` | Key UUID from SmartGateway dashboard |
| `HDFC_PRIVATE_KEY_PATH` | Server-only path to Atomo private PEM key |
| `HDFC_PUBLIC_KEY_PATH` | Server-side path to HDFC public PEM key |

The documented HDFC endpoints are:
- Sandbox: `https://smartgateway.hdfcuat.bank.in`
- Production: `https://smartgateway.hdfc.bank.in`

Generate a 2048-bit RSA key pair on a secure server or use HDFC dashboard key-generation flow. Share only Atomo public key with HDFC. Keep the private key outside the repository, outside the web root, and readable only by the application service account.

## Important blockers before enabling payment

1. HDFC merchant onboarding and sandbox access are not yet complete.
2. The approved pre-booking advance is USD 99 per unit for Electron, Proton, and Neutron. It is an advance only (not the full product price) and must be credited against the customer's final invoice. The final product prices, tax treatment, shipping charges, and HDFC merchant support for USD/international cards still require confirmation. Amounts must be configured and calculated server-side; do not accept amounts from the browser.
3. The repository currently has no durable order/payment database. A database-backed order record and idempotency strategy are required before creating gateway sessions.
4. Confirm the exact Node.js SDK version and HDFC-provided configuration with the bank. HDFC sample documents the Node.js `expresscheckout-nodejs` SDK and the `Juspay` constructor with JWE keys. Pin and audit the SDK version before adding it to production dependencies.
5. Configure an HTTPS return URL and, preferably, HDFC webhooks. Treat webhooks as notifications and verify final status server-to-server.

## Implementation sequence

- [x] Inspect Atomo Express routes, product data, pre-booking view, and environment loader.
- [x] Add a server-side HDFC configuration/readiness helper (payment stays disabled by default).
- [x] Set the pre-booking advance to USD 99 per unit for Electron, Proton, and Neutron; credit it toward the final invoice.
- [ ] Confirm final product prices, tax treatment, shipping policy, and HDFC merchant support for USD/international cards.
- [ ] Add durable order and payment tables with unique order IDs and idempotency.
- [ ] Confirm HDFC sandbox credentials, key UUID, public/private key handling, and SDK version.
- [ ] Implement session creation and return/status verification.
- [ ] Add webhook handling, retry-safe state transitions, and customer confirmation.
- [ ] Test success, failure, pending, duplicate callback, amount mismatch, and abandoned checkout.
- [ ] Complete HDFC QA sign-off before enabling production.

## Official references

- [HDFC Web SDK prerequisites](https://smartgateway.hdfc.bank.in/docs/hypercheckout-mobile-sdk/web/overview/pre-requisites)
- [HDFC backend setup and key generation](https://smartgateway.hdfc.bank.in/docs/hypercheckout-mobile-sdk/web/sample-project-setup/backend-setup)
- [HDFC create order/session](https://smartgateway.hdfc.bank.in/docs/hypercheckout-mobile-sdk/web/how-to-integrate-sdks/create-an-order-to-open-payment-page)
- [HDFC payment response verification](https://smartgateway.hdfc.bank.in/docs/hypercheckout-mobile-sdk/web/how-to-integrate-sdks/handle-payment-responses)