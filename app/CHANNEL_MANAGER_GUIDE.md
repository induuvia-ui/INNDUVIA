# INNDUVIA — Channel Sync (white-label, powered by ZimmerStack)

## The big idea — read this first
INNDUVIA is the brand the hotel sees. ZimmerStack is your **supplier**, hidden in the
backend. You (INNDUVIA) sign **ONE** partner contract with ZimmerStack and get **ONE**
master API key. Every hotel becomes a "property" **under your master account** —
created automatically. The hotel owner never sees ZimmerStack, never enters a key,
never signs up anywhere. They just press **"Turn on channel sync"** in INNDUVIA.

```
HOTEL OWNER                    INNDUVIA (you)                     ZimmerStack (hidden supplier)
 logs in, adds hotel   ──►   backend: 1 master key    ──►   1 master account
 presses "Turn on sync" ─►   auto-creates a property  ──►   property #123 for this hotel
 toggles Agoda/Booking  ─►   syncAri pushes rooms     ──►   OTAs updated
 booking comes in       ◄─   webhook saves to PMS     ◄─   OTA booking
```

## One-time setup (you do this ONCE, as INNDUVIA)
1. Apply for a **ZimmerStack partner/reseller account** (business email, company = Indu Divine / INNDUVIA).
2. They give you: a **test master key** `zsk_test_...`, later a **live master key** `zsk_live_...`, and a **webhook signing secret**.
3. Put them in your backend secrets (never in the app):
   ```
   cd functions && npm install && cd ..
   firebase functions:secrets:set ZIMMER_MASTER_KEY      # paste zsk_test_...
   firebase functions:secrets:set ZIMMER_WEBHOOK_SECRET  # paste the signing secret
   firebase deploy --only functions
   ```
4. In the ZimmerStack partner portal, register your **zimmerWebhook** URL (printed after deploy).

That's it. You do NOT repeat this per hotel.

## What happens per hotel (automatic — no manual work)
1. Owner signs up on INNDUVIA, adds hotel name + room types.
2. (On your paid plan) Owner opens **Channel Sync** → presses **Turn on channel sync**.
3. The app calls **`enableChannelSync`** → your backend uses the master key to
   **create a property** for this hotel under your account, and saves the mapping
   (`properties/{code} = { uid }`). Owner sees "Channel sync is on". No code, no key, nothing.
4. Owner toggles Agoda / Booking.com etc. → `syncAri` pushes their rooms & rates.
5. An OTA booking → ZimmerStack → `zimmerWebhook` → appears in their PMS calendar.

## "After they pay, what do I give them?" — nothing to hand over
Because it's white-label, there's no key or code to send a hotel. When their
subscription is active, you just let the **Turn on channel sync** button provision
them automatically. The only things that EVER touch ZimmerStack are your 3 backend
secrets, set once by you.

## The 3 backend functions (in `functions/index.js`)
- **enableChannelSync** — auto-creates the hotel's property under your master account (no owner input).
- **syncAri** — pushes availability/rates/restrictions, **batched + 429 retry/backoff** (rate-limit safe).
- **zimmerWebhook** — receives OTA/website bookings, **verifies signature**, writes them into the PMS.

## Test in the sandbox (use `zsk_test_`)
- Press Turn on sync in a test hotel → confirm a property is created and `properties/{code}` mapping is saved.
- Simulate an OTA booking (ZimmerStack sandbox) → it should hit `zimmerWebhook` → show in the PMS.
- Simulate a throttling fault → confirm the retry/backoff works. Nothing reaches a real guest/OTA.

## Go live
Swap `ZIMMER_MASTER_KEY` to the `zsk_live_` key, redeploy, register the live webhook. Done.

## Fill these from the ZimmerStack docs (marked `TODO (docs)` in index.js)
- "create property" endpoint path + fields, and the returned property code field name
- exact ARI endpoint path + payload field names
- the webhook signature header name (code assumes `X-ZS-Signature`)
- booking webhook field names (guest, dates, channel, balance, property)

## Rate limits — already handled
The `zs()` helper sends updates as **one batched call** and, on HTTP 429, **retries with
backoff** (1s → 2s → 4s → 8s → 15s). For very high volume later, move pushes onto a
**Cloud Tasks / Pub-Sub queue** so they drain at a steady, safe pace.

## The one wiring step to add after deploy
In the app, wire the two buttons to the live functions (I'll do this once your functions are deployed):
```js
import { getFunctions, httpsCallable } from "firebase/functions";
const fns = getFunctions();
await httpsCallable(fns, "enableChannelSync")({ hotelName, address });  // on "Turn on sync"
await httpsCallable(fns, "syncAri")({ items: changedItems });           // when availability changes
```
Right now those buttons work in demo mode (local only) so you can see the full flow.
