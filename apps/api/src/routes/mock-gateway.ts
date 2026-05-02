// Mock payment gateway pages. Mounted only when DEMO_MODE is on (the api
// app guard in app.ts), so production deployments serve a 404 for these
// paths regardless of which gateway is configured.
//
// Two routes per gateway:
//   GET /mock-gateway/<gw>?token=<jwt>     → render the confirm/decline page
//   POST /mock-gateway/<gw>/complete       → fire webhook + 302 back to API callback
//
// The "complete" handler is what really mimics the real flow: it (a) sends
// an HMAC-signed webhook to /api/v1/webhooks/<gw> via fire-and-forget, and
// (b) 302-redirects the user to /api/v1/payments/_/callback with HMAC-signed
// query params. Both arrive at the processor independently; the processor
// is idempotent.

import { Router } from "express";
import { env } from "../config/env.js";
import { logger } from "../lib/logger.js";
import {
  decodeMockToken as decodeZainCashToken,
  signRedirect as zainCashSignRedirect,
  signWebhook as zainCashSignWebhook,
} from "../services/payments/mocks/zaincash.mock.js";
import {
  decodeMockToken as decodeKiCardToken,
  signRedirect as kiCardSignRedirect,
  signWebhook as kiCardSignWebhook,
} from "../services/payments/mocks/kicard.mock.js";

export const mockGatewayRouter = Router();

interface DecodedToken {
  ref: string;
  amount: number;
  returnUrl: string;
  webhookUrl: string;
  description: string;
  exp: number;
}

function renderPage(gatewayLabel: string, ar: { primary: string; accent: string }, token: string, decoded: DecodedToken): string {
  // Inline minimal HTML — no Next, no React. We only need three POST buttons.
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>${gatewayLabel} — صفحة دفع تجريبية</title>
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <style>
    *{box-sizing:border-box}body{font-family:-apple-system,system-ui,Tajawal,sans-serif;background:#f8fafc;color:#0f172a;margin:0;padding:24px}
    .card{max-width:420px;margin:40px auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;box-shadow:0 4px 6px -1px rgba(15,23,42,.06)}
    .head{padding:20px 24px;background:${ar.primary};color:#fff}
    .head h1{margin:0 0 4px;font-size:20px}.head p{margin:0;opacity:.85;font-size:13px}
    .body{padding:20px 24px}
    .row{display:flex;justify-content:space-between;padding:8px 0;font-size:14px;border-bottom:1px dashed #e2e8f0}.row:last-child{border:0}
    .row span:first-child{color:#64748b}
    .actions{display:flex;flex-direction:column;gap:8px;padding:16px 24px 24px}
    button{font:inherit;font-weight:600;padding:12px;border-radius:10px;border:0;cursor:pointer;color:#fff}
    .ok{background:#16a34a}.fail{background:#dc2626}.cancel{background:#475569}
    .note{font-size:12px;color:#64748b;text-align:center;margin-top:12px}
  </style>
</head>
<body>
  <main class="card">
    <header class="head">
      <h1>${gatewayLabel}</h1>
      <p>صفحة دفع تجريبية — لاختبار التدفق الكامل</p>
    </header>
    <div class="body">
      <div class="row"><span>المرجع</span><strong dir="ltr">${decoded.ref}</strong></div>
      <div class="row"><span>المبلغ</span><strong dir="ltr">${new Intl.NumberFormat("ar-IQ").format(decoded.amount)} د.ع</strong></div>
      <div class="row"><span>الوصف</span><strong>${escapeHtml(decoded.description)}</strong></div>
      <div class="row"><span>صلاحية الجلسة</span><strong dir="ltr">${new Date(decoded.exp * 1000).toLocaleString("ar-IQ", { timeZone: "Asia/Baghdad" })}</strong></div>
    </div>
    <form method="post" action="/mock-gateway/${ar.accent}/complete" class="actions">
      <input type="hidden" name="token" value="${escapeHtml(token)}" />
      <button class="ok" type="submit" name="outcome" value="success">نجح الدفع</button>
      <button class="fail" type="submit" name="outcome" value="failed">فشل الدفع</button>
      <button class="cancel" type="submit" name="outcome" value="cancelled">إلغاء</button>
    </form>
    <p class="note">هذه صفحة تجريبية — لن يتم خصم أي مبلغ فعلي.</p>
  </main>
</body>
</html>`;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// ───── ZainCash routes ────────────────────────────────────────────────

mockGatewayRouter.get("/zaincash", (req, res) => {
  const token = typeof req.query.token === "string" ? req.query.token : "";
  const decoded = decodeZainCashToken(token);
  if (!decoded) {
    res.status(400).send("صلاحية الجلسة منتهية أو الرمز غير صالح");
    return;
  }
  res.set("content-type", "text/html; charset=utf-8");
  res.send(renderPage("ZainCash", { primary: "#1e3a8a", accent: "zaincash" }, token, decoded));
});

mockGatewayRouter.post("/zaincash/complete", async (req, res) => {
  const token = typeof req.body.token === "string" ? req.body.token : "";
  const outcome = String(req.body.outcome ?? "");
  const decoded = decodeZainCashToken(token);
  if (!decoded) {
    res.status(400).send("صلاحية الجلسة منتهية");
    return;
  }
  const status = outcome === "success" ? "success" : outcome === "cancelled" ? "cancelled" : "failed";
  // Async webhook — fire-and-forget. The real gateway sends webhooks
  // asynchronously, so we mimic that here.
  void fireWebhook(decoded.webhookUrl, "zaincash", { ref: decoded.ref, status, amount: decoded.amount }, zainCashSignWebhook);
  // 302 back to the API callback with signed query params.
  const redirect = zainCashSignRedirect(decoded.returnUrl, { ref: decoded.ref, status });
  res.redirect(302, redirect);
});

// ───── KiCard routes ──────────────────────────────────────────────────

mockGatewayRouter.get("/kicard", (req, res) => {
  const token = typeof req.query.token === "string" ? req.query.token : "";
  const decoded = decodeKiCardToken(token);
  if (!decoded) {
    res.status(400).send("صلاحية الجلسة منتهية أو الرمز غير صالح");
    return;
  }
  res.set("content-type", "text/html; charset=utf-8");
  res.send(renderPage("KiCard", { primary: "#7c2d12", accent: "kicard" }, token, decoded));
});

mockGatewayRouter.post("/kicard/complete", async (req, res) => {
  const token = typeof req.body.token === "string" ? req.body.token : "";
  const outcome = String(req.body.outcome ?? "");
  const decoded = decodeKiCardToken(token);
  if (!decoded) {
    res.status(400).send("صلاحية الجلسة منتهية");
    return;
  }
  const status = outcome === "success" ? "success" : outcome === "cancelled" ? "cancelled" : "failed";
  void fireWebhook(decoded.webhookUrl, "kicard", { ref: decoded.ref, status, amount: decoded.amount }, kiCardSignWebhook);
  const redirect = kiCardSignRedirect(decoded.returnUrl, { ref: decoded.ref, status });
  res.redirect(302, redirect);
});

// ───── Webhook delivery ───────────────────────────────────────────────

async function fireWebhook(
  url: string,
  gateway: "zaincash" | "kicard",
  payload: Record<string, unknown>,
  signer: (p: Record<string, unknown>) => { body: string; signature: string },
): Promise<void> {
  // Tiny stagger so the redirect-back hits the callback first about half the
  // time. That keeps the "one path arriving first" race exercised in dev,
  // exactly what the processor's idempotency guard handles in prod.
  await new Promise((r) => setTimeout(r, Math.floor(Math.random() * 200) + 50));
  try {
    const { body, signature } = signer(payload);
    const headerName = gateway === "zaincash" ? "x-zaincash-signature" : "x-kicard-signature";
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [headerName]: signature,
      },
      body,
    });
    if (!res.ok) {
      logger.warn({ gateway, status: res.status }, "mock webhook delivery non-2xx");
    }
  } catch (err) {
    logger.warn({ err, gateway, url }, "mock webhook delivery failed");
  }
}

// keep the env unused-import hush
void env.NODE_ENV;
