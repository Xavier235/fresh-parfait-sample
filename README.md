# Tizo's Parfait — Official Shop

Official shopfront for Tizo's Parfait (parfait + yogurt, order on WhatsApp).

- Medium ₦3,000
- Large ₦4,000
- Yogurt ₦3,500
- WhatsApp / phone: +234 807 266 7409
- Product pictures are real Tizo's Parfait photos supplied by the owner (parfait cups, topping from above, and the labelled Greek Yogurt tub)
- Interactive: scroll layers, Medium/Large comparison slider, multi-item order list

## How ordering works

The customer sets quantities, adds name/phone/delivery note, and taps **Place order** on the page. The page POSTs the order to `/api/order` (a Vercel serverless function in `api/order.js`), which formats the same readable order list and sends it automatically to Tizo's Parfait's WhatsApp server-side. The page only shows "Order sent" after the server confirms the send succeeded. The function stores nothing, logs no customer details, and takes no payment; the total is items-only and delivery/payment are confirmed with the customer afterwards.

If the automatic send fails, the page honestly says so and shows quiet fallbacks: a WhatsApp link with the same list prefilled, and Copy order.

Note: the automatic flow needs a server, so it lives on the Vercel primary link. The GitHub Pages fallback is static-only and cannot run `/api/order` — there, Place order will fail honestly and the WhatsApp/Copy fallback is the way to send.

## One-time setup still needed: her CallMeBot activation

Chosen route: CallMeBot (free for personal use, sends to the owner's own number — verified against callmebot.com). The owner activates it once from the phone that receives orders:

1. Open https://www.callmebot.com/?ae_global_templates=setup-whatsapp and save the bot number shown there into contacts (CallMeBot rotates this number and sometimes shows it masked/full — use the number on that official page, or contact support@callmebot.com as the page directs).
2. Send that bot contact this exact WhatsApp message: `I allow callmebot to send me messages`
3. The bot replies with her personal APIKEY ("API Activated for your phone number. Your APIKEY is ...").

Then put that key only in Vercel: project **tizos-parfait → Settings → Environment Variables → add `WHATSAPP_APIKEY`** with the key as the value, then redeploy. Never put the key in this repo, in index.html, or in chat. `.env.example` lists the variable names only. Until this is done, `/api/order` returns 503 `not_configured` and the page shows the fallback — no fake "sent" claim.

Endpoint used by the function (server-side only): `https://api.callmebot.com/whatsapp.php?phone=[number]&text=[urlencoded message]&apikey=[key]`.

Optional switch: set `WHATSAPP_PROVIDER=meta` plus `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` to use the official WhatsApp Business Cloud API instead (needs a Meta app and a registered business number — more setup, possible per-message cost).

Security basics: server-side validation against a fixed catalog/prices, field length caps, a honeypot field, secrets only in server env vars, no customer data stored. Real rate-limiting would need extra infrastructure.

Pending from the business owner (not claimed on the page): delivery area/fee. No flavours or toppings are offered; the page says to message on WhatsApp to confirm delivery.

Logo: Tizo's Parfait's real logo (images/logo.webp, green oval badge), shown unsqueezed in the header with a gentle float and light pointer tilt on its container; all motion off under prefers-reduced-motion. Instagram: @tizo_parfait. The browser-tab icon stays a simple clean cup mark because the detailed badge text is not legible at favicon size.
