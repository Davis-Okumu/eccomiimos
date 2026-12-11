# ECCOMIIMOS Payment Configuration

## 1. Purpose

ECCOMIIMOS uses centralized environment-driven payment configuration.

Supported customer payment methods:

- M-Pesa
- Card payments

Provider implementations:

- Direct M-Pesa integration through Daraja.
- M-Pesa through Paystack where supported.
- Card checkout through Paystack.

The provider registry selects the configured implementation.

Individual payment adapters must not contain merchant credentials.

Configuration readiness does not authorize payment execution.

## 2. Authoritative configuration files

| File | Responsibility |
| --- | --- |
| `.env` | Private deployment configuration |
| `.env.example` | Main application configuration reference |
| `.env.payments.example` | Generated payment-only configuration reference |
| `src/config/env.schema.js` | Authoritative validation rules |
| `src/config/env.js` | Central application configuration |
| `src/modules/payments/online-payment.config.js` | Payment configuration normalization |
| `src/modules/payments/payment-provider.registry.js` | Provider selection |
| `src/modules/payments/online-payment.runtime.js` | Runtime readiness and execution safeguard |

Merchant values belong in the private backend environment.

They must never be placed in frontend or administrator Vite variables,
browser storage, source code, public documentation, screenshots or reports.

The payment reference is not a replacement for the complete backend
environment file.

## 3. Central payment variables

| Variable | Responsibility |
| --- | --- |
| PAYMENTS_ENABLED | Master configuration switch |
| PAYMENTS_MODE | Payment provider environment |
| PAYMENTS_TIMEOUT_MS | Provider HTTP request timeout |
| PAYMENT_RECONCILE_INTERVAL_SECONDS | Reconciliation interval |

Current supported environment selection is validated by the central schema.

The current preparation baseline keeps payment execution disabled.

## 4. M-Pesa variables

| Variable | Responsibility |
| --- | --- |
| MPESA_ENABLED | M-Pesa configuration switch |
| MPESA_PAYMENT_PROVIDER | M-Pesa adapter selection |
| MPESA_ENVIRONMENT | Direct M-Pesa environment |
| MPESA_CONSUMER_KEY | Confidential Daraja credential |
| MPESA_CONSUMER_SECRET | Confidential Daraja credential |
| MPESA_SHORTCODE | Merchant shortcode |
| MPESA_PASSKEY | Confidential direct M-Pesa passkey |
| MPESA_TRANSACTION_TYPE | Configured transaction type |
| MPESA_CALLBACK_URL | Direct M-Pesa callback destination |
| MPESA_PAYMENT_MIN_MINOR | Application minimum amount |
| MPESA_PAYMENT_MAX_MINOR | Application maximum amount |

The exact accepted provider values and transaction types are defined
by the installed environment schema and generated template.

The Paystack-backed M-Pesa implementation uses the Paystack
configuration where required by the provider contract.

Direct M-Pesa callback delivery alone is not sufficient evidence
for automatic financial settlement.

Independent authoritative verification must be established and tested
before direct M-Pesa settlement can be authorized.

## 5. Card and Paystack variables

| Variable | Responsibility |
| --- | --- |
| CARD_PAYMENTS_ENABLED | Card configuration switch |
| CARD_PAYMENT_PROVIDER | Card adapter selection |
| CARD_PAYMENT_MIN_MINOR | Application minimum card amount |
| CARD_PAYMENT_MAX_MINOR | Application maximum card amount |
| PAYSTACK_SECRET_KEY | Confidential Paystack credential |
| PAYSTACK_CALLBACK_URL | Configured checkout return destination |
| PAYSTACK_WEBHOOK_SIGNING_SECRET | Configured webhook signing credential |
| PAYSTACK_WEBHOOK_PREVIOUS_SIGNING_SECRET | Previous signing credential for controlled rotation |

Paystack credentials are backend-only.

Merchant eligibility, supported channels, signing arrangements and
provider-issued constraints must be confirmed by the authorized
business owner against the provider's current requirements.

## 6. Dynamic provider selection

The application supports the following configuration scenarios:

| Scenario | Intended integration |
| --- | --- |
| Payments disabled | No online payment execution |
| M-Pesa only | Configured M-Pesa adapter |
| Card only | Paystack card adapter |
| Both methods configured | Selected M-Pesa adapter and Paystack cards |

The registry determines which implementations are configured.

Customer method discovery must report actual runtime availability,
not merely whether credentials are present.

Changing credentials or selecting an already-supported provider should
not require rewriting payment business logic.

Adding an entirely new payment provider requires a separately
implemented and tested adapter.

## 7. Financial amount precision

Payment limits use integer currency minor units.

For Kenyan shillings:

- KES 1.00 = 100 minor units.
- KES 100.00 = 10000 minor units.
- KES 1000.00 = 100000 minor units.

M-Pesa application limits must be ordered whole-shilling amounts.

Application limits do not override merchant-specific or provider limits.

Database decimal representations must be converted exactly.

Amounts with extra trailing zero decimal places are compatible
when they represent an exact minor-unit amount.

True fractional minor units must be rejected rather than rounded.

## 8. Callback and webhook requirements

Checkout return URLs and provider webhook endpoints have different
responsibilities.

A browser returning from checkout does not prove that payment succeeded.

The exact deployed webhook URL must be derived from the registered
backend route, application API prefix and deployment domain.

Relevant files include:

- src/routes/module-registry.js
- src/routes/interface-router.js
- src/routes/webhook.routes.js
- src/modules/payments/online-payment-webhook.service.js

Webhook handling must retain the required original request body
for signature verification where applicable.

Authenticated callback ingestion, durable event storage, duplicate
detection and provider verification are separate controls.

Financial settlement requires independently verified evidence
matched to the stored payment intent.

## 9. Offline configuration tools

Run these commands from the backend directory.

Generate a sanitized configuration report:

    node scripts/payment-config.check.js --report

Execute offline configuration contracts:

    node scripts/payment-config.check.js --self-test

Display the generated payment environment reference:

    node scripts/payment-config.check.js --template

Execute the consolidated offline acceptance suite:

    node scripts/payment-acceptance.js

The acceptance suite uses isolated test files and synthetic
configuration. It includes an application-level network guard.

It does not establish live provider or database compatibility.

Never redirect the generated template into the actual .env file.

Do not publish complete environment contents when diagnosing errors.

## 10. Configuration lifecycle

Central configuration is validated during application initialization.

The current architecture does not promise automatic hot reloading
of environment changes.

Deployment environment variables may take precedence over file-based
configuration.

A controlled application restart and readiness verification are
required after an authorized configuration change.

Credentials and environment switches remain distinct from
authorization to execute financial operations.

No undocumented environment switch should be invented to bypass
the payment or refund execution safeguards.

## 11. Current safe reference

Use the installed `.env.payments.example` as the authoritative
payment-variable reference.

The preparation baseline retains:

    PAYMENTS_ENABLED=false
    MPESA_ENABLED=false
    CARD_PAYMENTS_ENABLED=false

Do not replace the actual environment file with this reference.

The payment runtime remains intentionally locked pending genuine
authentication, database integration, provider acceptance and
authorized deployment review.

## 12. Troubleshooting

| Finding | Required investigation |
| --- | --- |
| Method unavailable | Central configuration and runtime readiness |
| Configuration rejected | Missing, invalid or duplicate settings |
| Environment mismatch | Inconsistent payment mode and provider configuration |
| Invalid amount | Minor-unit precision and configured limits |
| Payment pending | Stored intent and verified reconciliation evidence |
| Duplicate webhook | Durable event identity and idempotency |
| Provider reference conflict | Stored correlation and quarantine records |
| Checkout returned but invoice unpaid | Independent provider verification |
| Refund unavailable | Refund eligibility, approvals and execution safeguard |
| Customer data unavailable | Genuine authentication and ownership authorization |

Never manually mark payment successful merely because a customer
reports that a transaction succeeded.

Never retry an uncertain payment initiation blindly.

Never bypass financial audit, ownership or settlement protections.
