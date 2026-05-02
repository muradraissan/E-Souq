# Souq — Payment Flow

Two payment surfaces share one processing engine:

- **Order checkout** (`POST /api/v1/orders`) — creates N orders for an N-store cart, each with its own payment row.
- **Subscription renewal** (`POST /api/v1/merchant/subscription/renew`) — creates a placeholder subscription row + a payment row, gateway-only (no COD).

Both go through the same gateway abstraction (`apps/api/src/services/payments/gateway.interface.ts`) and the same processor (`processVerifiedResult`) — that's why the rest of the system never has to know whether the payment was for goods or for a subscription.

## Cash on delivery (COD)

The simplest path. No gateway involvement; payment row stays `pending` until the merchant marks the order delivered (Stage 6 work).

```
Customer                  apps/web                  apps/api                 DB
   │                         │                         │                      │
   │  submit checkout        │                         │                      │
   │ ──────────────────────▶ │                         │                      │
   │                         │  POST /api/v1/orders    │                      │
   │                         │ ──────────────────────▶ │                      │
   │                         │                         │  txn: orders +       │
   │                         │                         │    order_items +     │
   │                         │                         │    payments(pending) │
   │                         │                         │ ──────────────────▶  │
   │                         │  { orders, redirect_url:null, pending_payments:[] }
   │                         │ ◀────────────────────── │                      │
   │  /checkout/confirmation │                         │                      │
   │ ◀────────────────────── │                         │                      │
```

Order is `pending` / `payment_status='pending'` until the merchant ships and (eventually) marks delivered. Stage 6 will surface that state machine in the merchant order view.

## ZainCash (mock today, real later)

```
Customer            apps/web         apps/api            ZainCash mock      DB
   │                   │                │                     │             │
   │ submit checkout   │                │                     │             │
   │ ────────────────▶ │                │                     │             │
   │                   │  POST /orders  │                     │             │
   │                   │ ─────────────▶ │                     │             │
   │                   │                │ txn: order + payment(pending)     │
   │                   │                │ ──────────────────────────────▶ │
   │                   │                │ resolveGateway('zaincash')        │
   │                   │                │ .initiate({...})                  │
   │                   │                │   ─ generates zc_<uuid>           │
   │                   │                │   ─ JWT-signs session token       │
   │                   │                │ payment.update(gatewayRefId=…)   │
   │                   │                │ ──────────────────────────────▶ │
   │                   │ { redirect_url: '/mock-gateway/zaincash?token=…' } │
   │                   │ ◀───────────── │                                   │
   │ window.location.href = redirect_url                                    │
   │ ──────────────────────────────────────▶ │                              │
   │                                          │ render page (3 buttons)     │
   │ click "نجح"                              │                             │
   │ ───────────────────────────────────────▶│                             │
   │                                          │ POST /complete?outcome=success
   │                                          │  ─ fire-and-forget webhook ─┼──▶ POST /webhooks/zaincash
   │                                          │  ─ 302 redirect-back        │      ↓
   │                                          │                             │   verifyWebhook (HMAC-SHA256 hex)
   │                                          │                             │   processVerifiedResult(...)
   │                                          │                             │   payment='paid', order='confirmed'
   │ 302 → /api/v1/payments/_/callback        │                             │
   │ ────────────────────────────────────────▶│ verifyCallback (whitelist)  │
   │                                          │ processVerifiedResult(...)  │
   │                                          │ idempotent — no-op if webhook beat us
   │                                          │ 302 → /payments/<ref>/return
   │ 302 → /payments/<ref>/return             │                             │
   │ ◀────────────────────────────────────────                              │
   │ poll /payments/<ref>/status (1s × 10)                                  │
   │ ──────────────────────────▶ already 'paid' → /checkout/confirmation    │
```

Critical properties:

- **Two paths in, one resolution.** The webhook (server-to-server) and the callback (user-redirect) both call `processVerifiedResult`. Whichever arrives first transitions the payment; the other one finds `status='paid'` and returns `alreadyFinal: true`.
- **Signed-field whitelist on callback.** Only `ref`, `status`, `reason` participate in the HMAC. `gateway` (which the API uses to route to the right verifier) is metadata and excluded — otherwise URL composition would break the signature.
- **Webhook signs the raw bytes.** `x-zaincash-signature` is HMAC-SHA256 (hex) over `req.rawBody` exactly as received. Reordering keys at parse time would break verification, so we capture rawBody during `express.json` parsing (`security.ts`).
- **No state changes outside the processor.** Webhook routes always return 200. Bad signatures are logged + audited (`webhook.signature_invalid`) but don't change state.

## KiCard (mock today, real later)

Same shape as ZainCash with three deliberate differences to exercise the gateway abstraction:

| | ZainCash | KiCard |
|---|---|---|
| Algo | HMAC-SHA256 | HMAC-SHA512 |
| Encoding | hex | base64 |
| Webhook signs over | raw body bytes | canonical (sorted-key) JSON of body |
| Sig param name | `sig` | `signature` |
| Sig header name | `x-zaincash-signature` | `x-kicard-signature` |
| Mock URL | `/mock-gateway/zaincash` | `/mock-gateway/kicard` |
| Ref prefix | `zc_<uuid>` | `kc_<uuid>` |

If a future gateway uses ECDSA / detached JWS, the only files that change are `services/payments/mocks/<gw>.mock.ts` (replaced by the real client) and the registry in `services/payments/index.ts`. Routes, processor, frontend — all unchanged.

## Subscription renewal

```
Merchant                 apps/web             apps/api               Gateway      DB
   │                        │                    │                       │        │
   │ click "تجديد الاشتراك" │                    │                       │        │
   │ ─────────────────────▶ │                    │                       │        │
   │                        │ POST /merchant/subscription/renew          │        │
   │                        │ Idempotency-Key: <uuid>                    │        │
   │                        │ ─────────────────▶ │                       │        │
   │                        │                    │ txn: Subscription(trial)+      │
   │                        │                    │    Payment(pending, sub_id)    │
   │                        │                    │ ─────────────────────────────▶ │
   │                        │                    │ gateway.initiate                │
   │                        │                    │ ─────────────────────▶ ────────│
   │                        │                    │                       gw_ref   │
   │                        │ { redirect_url }   │                                │
   │                        │ ◀───────────────── │                                │
   │ window.location = redirect_url                                                │
   │ ───────────────────────────────────────────────────────────▶ mock page        │
   │ confirm                                                       │                │
   │ ──────────────────────────────────────────────────────────▶  │                │
   │                                                                │  callback +   │
   │                                                                │  webhook → processVerifiedResult
   │                                                                │  ─ existing active sub? extend by 30d
   │                                                                │  ─ first time / expired? activate
   │                                                                │  audit: subscription.{activated|renewed}
   │ 302 → /payments/<ref>/return                                                  │
   │ poll status (payable_type='subscription') → /merchant/subscription/return     │
   │ verify subscription is now active → success card                              │
```

### Activation logic (handles all four cases)

```
                          ┌──────────────────────────────────────────────────────┐
                          │  on payment.success for payable_type='subscription'  │
                          └──────────────────────────────────────────────────────┘
                                                  │
                ┌─────────────────────────────────┴─────────────────────────────────┐
        merchant has another     OR    merchant has no other active sub            │
        non-cancelled active sub        (first time / previous expired / cancelled)│
        with expires_at > now                                                      │
                │                                       │
                ▼                                       ▼
        EXTEND:                                  ACTIVATE:
          other.expiresAt += 30d                   trial.status = 'active'
          trial.status = 'cancelled'               trial.startsAt = now
          (placeholder retired)                    trial.expiresAt = now + 30d
          audit: subscription.renewed              audit: subscription.activated
                                                   (or .renewed if a previous expired sub exists)
```

The "trial" placeholder pattern exists because `payments.subscription_id` is NOT NULL when `payable_type='subscription'` (CHECK constraint from Stage 1). The placeholder gives the payment row something to point at; the processor decides at activation time whether to fill it in or cancel it in favor of extending an existing active row.

## Idempotency layers

Three independent guards prevent double-charging:

1. **HTTP-layer idempotency** — `Idempotency-Key` header on `POST /orders` and `POST /merchant/subscription/renew`. Replays with same body return the cached response; replays with different body → `IDEMPOTENCY_001`. (Stage 4)
2. **Processor idempotency** — keyed on `payments.gateway_ref_id`. Already-final payments return `alreadyFinal: true` with no audit log, no notification, no DB write.
3. **Webhook + callback both call the processor.** Whichever arrives first wins; the other becomes a no-op replay. The mock fires the webhook with a 50–250ms random stagger so this race is exercised in dev.

## Audit log entries

Every payment-touching state change writes one row in `audit_logs`:

| Action | When |
|---|---|
| `payment.completed` | Successful payment processed (callback or webhook, whichever first) |
| `payment.failed` | Failed/cancelled payment processed |
| `subscription.activated` | First-ever activation OR activation after long gap |
| `subscription.renewed` | Existing active subscription's `expires_at` extended |
| `webhook.signature_invalid` | Webhook arrived with bad/missing signature (status still 200 to gateway) |

`subscription.expired` will be added by the daily cron (Stage 8).

## Things that look fragile but aren't

- **Mock writes the webhook before redirecting back** — but the redirect is followed faster than the webhook fires (50–250ms stagger). Either path can win. The processor handles whichever arrives first; the second is a no-op.
- **Multi-store electronic checkout** — `pending_payments` is an array; the web stashes it in `sessionStorage` and walks each in turn after the previous one's polling completes. If the user closes the tab between gateways, the unpaid orders stay `payment_status='pending'`. Stage 6 / 8 will add a "pay remaining" UI in `/orders/[orderNumber]`.
- **Webhook returns 200 even on bad signatures** — deliberate, per the gateway docs. Returning 4xx would make the gateway retry indefinitely; we just log + audit and move on.
- **Mock gateway routes are mounted only when `NODE_ENV !== 'production'`** — see `apps/api/src/app.ts`. In production every `/mock-gateway/*` path returns 404 via the global notFoundHandler.

## When real credentials arrive

Only these files change:

- `apps/api/src/services/payments/index.ts` — replace `zaincashMock` with the real `zaincashClient` for the `zaincash` key. KiCard same.
- `apps/api/src/services/payments/<gw>.real.ts` — new files implementing `PaymentGateway` with the actual HTTP client.
- `apps/api/src/app.ts` — drop the dev-only `/mock-gateway` mount (already gated by `NODE_ENV`).

Routes, processor, audit log, frontend return page, subscription flow — none of them know they're talking to a mock vs the real thing.
