# INNDUVIA — Full Backend Guide (cross-device, real-time)

This makes the QR features work **across devices**: a guest on their phone places an
order / makes a request / leaves a review, and it appears **instantly** on the owner's
screen (kitchen, inbox, reviews). It uses **Firebase Firestore** only — no servers to run.

## The big idea
```
GUEST PHONE (no login)                 FIRESTORE                     OWNER APP (logged in)
  scans room/table QR                                                 live listeners
  reads public menu      ──read──►   public/{hotelId}   ◄─write──     (owner publishes it)
  places order           ──create─►  orders/{hotelId}/items ─onSnapshot─►  Kitchen screen
  makes request          ──create─►  requests/{hotelId}/items ─────────►  Guest Requests
  leaves review          ──create─►  reviews/{hotelId}/items ──────────►  Reviews dashboard
                                        owner updates status (markDoc) ◄──
```
- **hotelId = the owner's Firebase uid.** Every QR link carries it as `&h=<uid>`.
- The app already does all of this in code — you only need to set the **security rules** below and deploy. No Cloud Functions are required for POS / requests / reviews. (Cloud Functions are only for the Channel Manager — see `CHANNEL_MANAGER_GUIDE.md`.)

## Firestore structure (created automatically as it's used)
- `owners/{uid}` — the owner's full private PMS state (already in use).
- `public/{uid}` — `{ name, posEnabled, menu, wifi, checkout, googleUrl }` — published by the owner's app on every save. Guests read this.
- `orders/{uid}/items/{id}` — guest food orders `{ id, table, src, items[], total, status, time, ts }`.
- `requests/{uid}/items/{id}` — guest service requests `{ room, guest, type, note, status, time, ts }`.
- `reviews/{uid}/items/{id}` — reviews/feedback `{ guest, rating, text, source, reply, time, ts }`.

## Step by step (one-time, ~5 minutes)

**1. Open your Firebase project** → Firestore Database. (If not created yet: create it in production mode.)

**2. Paste the security rules.** Firestore → Rules → paste the contents of `firestore.rules` (in this folder) → **Publish**. These rules:
- keep each owner's data private to them,
- let guests READ the public menu and CREATE orders/requests/reviews,
- let only the owner read/manage those items.

**3. That's it for the backend.** Deploy your updated app to Vercel (the new `app/` folder). When an owner logs in, the app:
- publishes their `public/{uid}` doc, and
- starts live listeners on orders/requests/reviews.

## How the QR links look (handled by the app)
- Table order: `https://innduvia.com/app/#/order?t=Table%201&h=<ownerUid>`
- Room portal: `https://innduvia.com/app/#/stay?room=Room%20101&h=<ownerUid>`
- Review link: `https://innduvia.com/app/#/review?g=<guest>&h=<ownerUid>`

The app puts `&h=<uid>` into the QR codes automatically once the owner is logged in (cloud mode). The QR images render on the live site via a free QR service.

## Test it (2 devices, or 2 browser tabs)
1. **Owner:** log in on the live site. Go to **Guest Portal / Tables & QR** — the QRs now point to your live hotel.
2. **Guest:** open a table/room QR link on your phone (or a second browser where you are NOT logged in). You'll see the live menu.
3. Place an order / make a request / leave a review on the phone.
4. **Owner screen updates instantly** — Kitchen, Guest Requests, or Reviews. Move an order along; it stays in sync.

## Anti-spam (recommended before heavy public use)
Because guests create documents without logging in, add **Firebase App Check** (reCAPTCHA) to stop bots:
- Firebase → App Check → register your web app with reCAPTCHA v3, then enforce it on Firestore.
- Optionally tighten the `create` rules to validate fields (e.g. limit sizes, require known keys).

## What runs where (summary)
- **No server needed** for POS, guest requests, reviews — Firestore + rules + the app do it all.
- **Cloud Functions** only for the Channel Manager (OTA sync) — see `CHANNEL_MANAGER_GUIDE.md`.
- **Demo mode** (no Firebase / preview) still works fully on-device; none of the cloud paths run there.
