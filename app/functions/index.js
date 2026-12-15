/**
 * INNDUVIA — Channel Sync backend (white-label, powered by ZimmerStack)
 * Firebase Cloud Functions (2nd gen, Node 20).
 *
 * IMPORTANT (white-label model):
 *   - INNDUVIA has ONE master ZimmerStack partner account + ONE master API key.
 *   - Each hotel is created as a "property" UNDER that master account, automatically.
 *   - The hotel owner NEVER sees ZimmerStack and enters nothing. They just press
 *     "Turn on channel sync" in INNDUVIA, and this backend does the rest.
 *
 * Three functions:
 *   1) enableChannelSync -> INNDUVIA auto-creates a property for this hotel (no owner input)
 *   2) syncAri           -> push availability/rates/restrictions to OTAs (batched + rate-limited)
 *   3) zimmerWebhook      -> receive OTA/website bookings, verify signature, save into the PMS
 *
 * SECURITY: the master key lives ONLY here (Firebase secret). Never in the app, never on GitHub.
 *
 * Lines marked `TODO (docs)` = fill exact endpoint path / field names from ZimmerStack docs.
 */
const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const admin = require("firebase-admin");
const crypto = require("crypto");

admin.initializeApp();
const db = admin.firestore();

const ZIMMER_MASTER_KEY = defineSecret("ZIMMER_MASTER_KEY");       // zsk_test_... then zsk_live_... (INNDUVIA's ONE key)
const ZIMMER_WEBHOOK_SECRET = defineSecret("ZIMMER_WEBHOOK_SECRET");
const BASE = "https://api.zimmerstack.com/api/v1/connect-api/v1";

/* ---- helper: call ZimmerStack with INNDUVIA master key; 429 retry/backoff ---- */
async function zs(path, { method = "GET", body, propertyCode, key } = {}) {
  const headers = { "Authorization": "Bearer " + key, "Content-Type": "application/json" };
  if (propertyCode) headers["X-ZS-Property"] = propertyCode;       // which hotel this request is for
  let attempt = 0;
  while (true) {
    const res = await fetch(BASE + path, {
      method, headers, body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 429 && attempt < 5) {                      // rate limited -> wait and retry
      const wait = Math.min(1000 * 2 ** attempt, 15000);          // 1s, 2s, 4s, 8s, 15s
      await new Promise((r) => setTimeout(r, wait));
      attempt++;
      continue;
    }
    const text = await res.text();
    if (!res.ok) throw new Error("ZimmerStack " + res.status + ": " + text);
    try { return JSON.parse(text); } catch { return text; }
  }
}

/* ---- 1) enableChannelSync: INNDUVIA provisions a property for this hotel ----
   The app calls this when the owner presses "Turn on channel sync".
   No owner input — we create the property under our master account. */
exports.enableChannelSync = onCall({ secrets: [ZIMMER_MASTER_KEY] }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Sign in required");
  const uid = req.auth.uid;
  const { hotelName, address } = req.data || {};

  // if this hotel already has a property, reuse it (don't create twice)
  const ownerRef = db.doc("owners/" + uid);
  const snap = await ownerRef.get();
  const state = snap.exists ? JSON.parse(snap.data().data || "{}") : {};
  if (state.channel && state.channel.propertyCode) {
    return { ok: true, propertyCode: state.channel.propertyCode, alreadyOn: true };
  }

  // create a new property under INNDUVIA's master account
  // TODO (docs): exact "create property" endpoint path + payload field names
  const created = await zs("/properties", {
    method: "POST",
    key: ZIMMER_MASTER_KEY.value(),
    body: { name: hotelName || "INNDUVIA hotel", address: address || "", ref: uid },
  });
  const propertyCode = created.propertyCode || created.id;         // TODO (docs): field name

  // save the mapping both ways
  state.channel = Object.assign({ connected: true, otas: [], log: [] }, state.channel, { connected: true, propertyCode });
  await ownerRef.set({ data: JSON.stringify(state), updated: Date.now() }, { merge: true });
  await db.doc("properties/" + propertyCode).set({ uid });         // so incoming bookings find this hotel

  return { ok: true, propertyCode };
});

/* ---- 2) syncAri: the app calls this to push availability/rates/restrictions ---- */
exports.syncAri = onCall({ secrets: [ZIMMER_MASTER_KEY] }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Sign in required");
  const uid = req.auth.uid;
  const { items } = req.data || {};
  if (!Array.isArray(items)) throw new HttpsError("invalid-argument", "items[] required");

  const snap = await db.doc("owners/" + uid).get();
  const state = snap.exists ? JSON.parse(snap.data().data || "{}") : {};
  const propertyCode = state.channel && state.channel.propertyCode;
  if (!propertyCode) throw new HttpsError("failed-precondition", "Channel sync not enabled yet");

  // items = [{ roomTypeId, ratePlanId, date, available, price, stopSell, minStay }, ...]
  // Batch everything into ONE call (this is what keeps you under the rate limit).
  const payload = { updates: items };                              // TODO (docs): match ARI payload shape
  const result = await zs("/ari", {                                // TODO (docs): exact ARI endpoint path
    method: "POST", body: payload, propertyCode, key: ZIMMER_MASTER_KEY.value(),
  });
  return { ok: true, pushed: items.length, result };
});

/* ---- 3) zimmerWebhook: ZimmerStack POSTs OTA/website bookings here ---- */
exports.zimmerWebhook = onRequest({ secrets: [ZIMMER_WEBHOOK_SECRET] }, async (req, res) => {
  try {
    // verify the signature so only real ZimmerStack calls are accepted
    const raw = req.rawBody ? req.rawBody.toString("utf8") : JSON.stringify(req.body);
    const sig = req.get("X-ZS-Signature") || "";                   // TODO (docs): confirm header name
    const expected = crypto.createHmac("sha256", ZIMMER_WEBHOOK_SECRET.value()).update(raw).digest("hex");
    if (!timingSafeEqual(sig, expected)) { res.status(401).send("bad signature"); return; }

    const evt = req.body || {};
    const propertyCode = evt.property || evt.propertyCode;         // TODO (docs): field name
    const b = evt.booking || evt;                                  // TODO (docs): field name

    const uid = await uidForProperty(propertyCode);
    if (!uid) { res.status(202).send("no mapping"); return; }      // hotel not provisioned

    // write the booking into the owner's PMS data so it shows on the calendar/dashboard
    const ref = db.doc("owners/" + uid);
    await db.runTransaction(async (t) => {
      const snap = await t.get(ref);
      const state = snap.exists ? JSON.parse(snap.data().data) : { res: [] };
      state.res = state.res || [];
      state.res.unshift({
        g: b.guestName || "OTA guest",
        rt: b.roomType || "",
        in: b.checkIn, out: b.checkOut, n: b.nights || 1,
        bal: b.balance || 0,
        st: "confirmed",
        src: b.channel || "OTA",                                   // e.g. "Agoda"
        otaId: b.id,
      });
      t.set(ref, { data: JSON.stringify(state), updated: Date.now() }, { merge: true });
    });
    res.status(200).send("ok");
  } catch (e) {
    console.error(e);
    res.status(500).send("error");
  }
});

function timingSafeEqual(a, b) {
  const ab = Buffer.from(String(a)), bb = Buffer.from(String(b));
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

async function uidForProperty(propertyCode) {
  if (!propertyCode) return null;
  const doc = await db.doc("properties/" + propertyCode).get();
  return doc.exists ? doc.data().uid : null;
}
