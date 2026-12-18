// Tizo's Parfait — automatic WhatsApp order delivery (Vercel serverless).
// The page POSTs the order here; this function forwards it to the business
// WhatsApp number and forgets it. Nothing is stored, nothing is logged with
// customer details, and no payment is taken.
//
// Providers (server env vars only — never put these in client code or git):
//   Default: CallMeBot (free, sends to the owner's own number)
//     WHATSAPP_APIKEY            the apikey CallMeBot sends the owner
//     WHATSAPP_TO_NUMBER        destination number, default +2348072667409
//   Optional switch: official WhatsApp Business Cloud API (Meta)
//     WHATSAPP_TOKEN             Meta access token
//     WHATSAPP_PHONE_NUMBER_ID   Meta phone-number id
//     WHATSAPP_GRAPH_VERSION     optional, default v21.0
// If no provider credential is configured the endpoint honestly returns
// 503 not_configured and the page shows its WhatsApp/Copy fallback.

var CATALOG = {
  Medium: { label: "Medium parfait", price: 3000 },
  Large: { label: "Large parfait", price: 4000 },
  Yogurt: { label: "Yogurt", price: 3500 }
};
var MAX_QTY = 20;

function money(n) { return "\u20A6" + Math.round(n).toLocaleString("en-NG"); }

function cleanString(v, max) {
  if (typeof v !== "string") return "";
  return v.replace(/\s+/g, " ").trim().slice(0, max);
}
function cleanMultiline(v, max) {
  if (typeof v !== "string") return "";
  return v.replace(/\r\n/g, "\n").trim().slice(0, max);
}

function parseOrder(body) {
  var name = cleanString(body && body.name, 80);
  var phone = cleanString(body && body.phone, 40);
  var address = cleanMultiline(body && body.address, 500);
  var items = [];
  var total = 0;
  if (Array.isArray(body && body.items)) {
    body.items.forEach(function (it) {
      if (!it || typeof it.id !== "string") return;
      var item = CATALOG[it.id];
      if (!item) return;
      var qty = Number(it.qty);
      if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) return;
      items.push({ id: it.id, label: item.label, qty: qty, amount: item.price * qty });
      total += item.price * qty;
    });
  }
  return { name: name, phone: phone, address: address, items: items, total: total };
}

function formatOrder(order) {
  var lines = [];
  lines.push("New order from the Tizo's Parfait website.");
  if (order.name) lines.push("Name: " + order.name);
  if (order.phone) lines.push("Phone: " + order.phone);
  lines.push("Order:");
  order.items.forEach(function (it) {
    lines.push("- " + it.label + " x" + it.qty + " \u2014 " + money(it.amount));
  });
  lines.push("Items total: " + money(order.total));
  if (order.address) lines.push("Delivery address/note: " + order.address);
  lines.push("Please confirm availability, delivery and payment.");
  return lines.join("\n");
}

function sendJson(res, status, obj) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(obj));
}

async function sendViaCallMeBot(text) {
  var apikey = process.env.WHATSAPP_APIKEY || process.env.CALLMEBOT_APIKEY || "";
  var to = process.env.WHATSAPP_TO_NUMBER || "+2348072667409";
  if (!apikey) return { configured: false };
  var url =
    "https://api.callmebot.com/whatsapp.php?phone=" + encodeURIComponent(to) +
    "&text=" + encodeURIComponent(text) +
    "&apikey=" + encodeURIComponent(apikey);
  var ctrl = new AbortController();
  var timer = setTimeout(function () { ctrl.abort(); }, 10000);
  try {
    var r = await fetch(url, { signal: ctrl.signal });
    var bodyText = "";
    try { bodyText = await r.text(); } catch (e) { bodyText = ""; }
    // CallMeBot reports problems in its reply text (invalid key, unregistered
    // number, etc.) even on HTTP 200, so a plain 200 is not enough.
    var looksBad = /error|invalid|unregistered|wrong|fail|not allowed|apikey.*(wrong|invalid)/i.test(bodyText);
    return { configured: true, ok: r.ok && !looksBad, status: r.status, providerBody: bodyText.slice(0, 200) };
  } catch (e) {
    return { configured: true, ok: false, status: 0, providerBody: "network_error" };
  } finally {
    clearTimeout(timer);
  }
}

async function sendViaMeta(text, toDigits) {
  var token = process.env.WHATSAPP_TOKEN || "";
  var phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID || "";
  if (!token || !phoneId) return { configured: false };
  var version = process.env.WHATSAPP_GRAPH_VERSION || "v21.0";
  var url = "https://graph.facebook.com/" + encodeURIComponent(version) + "/" + encodeURIComponent(phoneId) + "/messages";
  var ctrl = new AbortController();
  var timer = setTimeout(function () { ctrl.abort(); }, 10000);
  try {
    var r = await fetch(url, {
      method: "POST",
      signal: ctrl.signal,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: toDigits,
        type: "text",
        text: { body: text }
      })
    });
    return { configured: true, ok: r.ok, status: r.status };
  } catch (e) {
    return { configured: true, ok: false, status: 0 };
  } finally {
    clearTimeout(timer);
  }
}

async function handler(req, res) {
  if (req.method !== "POST") {
    sendJson(res, 405, { ok: false, error: "method_not_allowed" });
    return;
  }

  var body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (e) { body = null; }
  }
  if (!body || typeof body !== "object") {
    sendJson(res, 400, { ok: false, error: "invalid_json" });
    return;
  }

  // Honeypot: real customers never fill this. Drop silently.
  if (typeof body.website === "string" && body.website.trim() !== "") {
    sendJson(res, 200, { ok: true });
    return;
  }

  var order = parseOrder(body);
  if (order.items.length === 0) {
    sendJson(res, 400, { ok: false, error: "empty_order" });
    return;
  }
  if (!order.name) {
    sendJson(res, 400, { ok: false, error: "missing_name" });
    return;
  }

  var text = formatOrder(order);
  if (text.length > 4000) {
    sendJson(res, 400, { ok: false, error: "too_long" });
    return;
  }

  var toEnv = process.env.WHATSAPP_TO_NUMBER || "+2348072667409";
  var toDigits = String(toEnv).replace(/\D/g, "");

  var result;
  if (process.env.WHATSAPP_PROVIDER === "meta") {
    result = await sendViaMeta(text, toDigits);
  } else {
    result = await sendViaCallMeBot(text);
    if (!result.configured) {
      // Fall through to Meta only if it happens to be configured.
      var meta = await sendViaMeta(text, toDigits);
      if (meta.configured) result = meta;
    }
  }

  if (!result.configured) {
    sendJson(res, 503, { ok: false, error: "not_configured" });
    return;
  }
  if (!result.ok) {
    sendJson(res, 502, { ok: false, error: "provider_error" });
    return;
  }
  sendJson(res, 200, { ok: true });
}

module.exports = handler;
module.exports._parseOrder = parseOrder;
module.exports._formatOrder = formatOrder;
