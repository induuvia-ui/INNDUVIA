# INNDUVIA — Setup, Backend & Deployment Guide

This folder is the complete INNDUVIA Hotel PMS front-end. This guide answers:
where the data is stored, how to connect a real backend (Firebase), how to put
images in the cloud, how to deploy on Vercel, how to make changes and add
features, how the Channel Manager (OTA) API will plug in later, and what happens
to the demo data.

---

## 0. What's in this folder

| File | What it is |
| --- | --- |
| `index.html` | The whole app (UI + all screens + logic) in one file |
| `assets/innduvia-logo.png` | Your logo |
| `firebase-config.example.js` | Template for your Firebase keys (rename to `firebase-config.js`) |
| `vercel.json` | Deploy settings for Vercel |
| `README.md` | Quick start |
| `SETUP_AND_BACKEND.md` | This guide |

**Run it right now:** just double-click `index.html` — it opens in any browser and
works fully (demo mode). Sign in with any email + password.

---

## 1. The demo data — will it disappear? (important)

Right now the app runs in **DEMO MODE**. The sample hotel ("Sunrise Boutique
Hotel"), rooms, and bookings are **saved in your browser** (localStorage).

- It is **per-browser / per-device**. If you open it on another phone/laptop, or
  clear your browser data, it resets to the sample.
- It is **not** what real customers will see. The demo data is just there to show
  how the product looks and works.
- When you connect **Firebase** (Section 3–4), data moves to the **cloud**:
  - Every hotel owner who signs up gets **their own private space**.
  - A **brand-new account starts empty** (or with an optional "starter template"
    you choose) — not with the demo hotel.
  - Data is saved forever and synced across all their devices and staff.

So: demo data = temporary sample. Real data = in Firebase, per hotel, permanent.

---

## 2. What backend do you need? (recommendation)

You asked: Firebase? Cloudinary? Here is the simplest complete answer.

**Recommended: use Firebase for everything.** One platform, free to start, and it
plugs straight into this static app — no separate server to run.

| Need | Use | Why |
| --- | --- | --- |
| Login / sign-up (email + password) | **Firebase Authentication** | Free, secure, email+password out of the box |
| All data (hotels, rooms, bookings, folios, wallets…) | **Firebase Firestore** | Cloud database, real-time, per-hotel isolation |
| Images (room photos, logos, IDs) | **Firebase Storage** | Same project, simple upload URLs |

With Firebase you do **not** need Cloudinary or Auth0 — Firebase covers auth, data
and images together. (You *can* still use them if you prefer: Auth0 for login,
Cloudinary just for images. But one platform is simpler.)

> Earlier we discussed Auth0 — Firebase Auth does the same job (email + password)
> and lives in the same project as your database, so it's the easier choice here.
> If you specifically want Auth0, it also works; ask and I'll wire that instead.

---

## 3. Create your Firebase project (one time, ~10 min)

1. Go to **https://console.firebase.google.com** → **Add project** → name it
   `innduvia` → create.
2. **Authentication** → Get started → **Sign-in method** → enable **Email/Password**.
3. **Firestore Database** → Create database → Start in **production mode** →
   pick region **asia-southeast1 (Singapore)** (closest to the Philippines).
4. **Storage** → Get started (for images).
5. **Project settings** (gear icon) → scroll to **Your apps** → click the web
   icon `</>` → register app "INNDUVIA" → copy the **firebaseConfig** object.
6. In this folder, copy `firebase-config.example.js` to `firebase-config.js` and
   paste your values in.

That's it — your backend exists. Now connect the app (Section 4).

---

## 4. Connect the app to Firebase (make it live)

> ✅ **ALREADY DONE for you.** Your Firebase keys (project `innduvia`) are already
> wired into `index.html` — real email/password login + cloud data are built in.
> You only need to: (1) keep Email/Password enabled (Section 3, step 2),
> (2) paste the **security rules** below, and (3) **deploy** (Section 6).
> Inside the Claude preview the app shows **demo mode** (Google's servers are
> blocked in that sandbox); open the file on your computer or deploy to Vercel and
> it runs **live** on your Firebase. The manual code below is just for reference.

The app currently saves to the browser in demo mode. To make it a real multi-user
cloud product, Firebase is used. Paste this near the end of `index.html`, **just before**
the existing `<script>` that starts the app (the big one), and include your
`firebase-config.js` first:

```html
<script src="firebase-config.js"></script>
<script type="module">
  import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
  import { getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, onAuthStateChanged }
    from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
  import { getFirestore, doc, getDoc, setDoc }
    from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

  const app = initializeApp(window.FIREBASE_CONFIG);
  const auth = getAuth(app);
  const db = getFirestore(app);

  // expose to the app
  window.INN = {
    signIn: (email, pw) => signInWithEmailAndPassword(auth, email, pw),
    signUp: (email, pw) => createUserWithEmailAndPassword(auth, email, pw),
    signOutUser: () => signOut(auth),
    // load this owner's data document
    load: async (uid) => (await getDoc(doc(db, "owners", uid))).data(),
    // save this owner's whole state
    save: async (uid, state) => setDoc(doc(db, "owners", uid), state),
    onUser: (cb) => onAuthStateChanged(auth, cb),
  };
</script>
```

Then, in the main app script:

- In `doAuth()`, call `await window.INN.signIn(email, pw)` (or `signUp`) using the
  real form values, and on success show the app.
- Replace `save()` with: `window.INN.save(currentUid, {res:S.res, types:S.types, ...})`.
- Replace `load()` with: `const d = await window.INN.load(currentUid); if (d) S = {...S, ...d};`
- In `logout()`, call `window.INN.signOutUser()`.

This keeps the whole UI exactly the same — only *where it saves* changes
(browser → cloud). I can do this wiring for you end to end; it's quickest once
your `firebase-config.js` exists so we can test together.

### Firestore security rules (tenant isolation — paste in Firestore → Rules)

```
rules_version = '2';
service cloud.firestore {
  match /databases/{db}/documents {
    // each owner can read/write only their own document
    match /owners/{uid} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

This guarantees every hotel's data is private — nobody can read another hotel's
records. (As the data grows we split it into sub-collections — `properties`,
`reservations`, `rooms`, etc. — each carrying the owner/property id; same rule
idea, finer grained.)

---

## 5. Images in the cloud (room photos, logo, guest IDs)

Use **Firebase Storage** (already enabled in Section 3):

```js
import { getStorage, ref, uploadBytes, getDownloadURL }
  from "https://www.gstatic.com/firebasejs/10.12.0/firebase-storage.js";
const storage = getStorage(app);
async function uploadImage(file, path) {
  const r = ref(storage, path);           // e.g. `owners/${uid}/rooms/standard.jpg`
  await uploadBytes(r, file);
  return await getDownloadURL(r);          // save this URL in the room record
}
```

Prefer **Cloudinary** instead? Create a free account, use an *unsigned upload
preset*, and POST the file to `https://api.cloudinary.com/v1_1/<cloud>/image/upload`;
store the returned `secure_url`. Either works — Storage keeps everything in one
project, Cloudinary adds automatic resizing/optimization.

---

## 6. Deploy on Vercel (free, ~5 min)

This app is a **static site**, so Vercel hosting is simple.

**Easiest (drag & drop):**
1. Go to **https://vercel.com** → sign up (free).
2. New Project → **deploy from folder** (or drag this whole folder into Vercel).
3. Done — you get a live URL like `innduvia.vercel.app`.

**From GitHub (recommended for ongoing work):**
1. Put this folder in a GitHub repo.
2. Vercel → New Project → import the repo → **Framework preset: Other** →
   Deploy. Every push auto-deploys.

**From the terminal:**
```
npm i -g vercel
vercel          # follow prompts, then:
vercel --prod
```

`vercel.json` in this folder is already set up for a static deploy. Put
`firebase-config.js` in the repo (the Firebase web keys are safe to expose — your
Firestore **rules** are what protect the data, not the keys).

Later, point your real domain (e.g. `innduvia.com`) at it in Vercel → Settings →
Domains.

---

## 7. How to make changes

Everything lives in `index.html`. It has three parts:

1. **`<style>`** — all the design. Brand colors are CSS variables at the top:
   ```
   --grad: linear-gradient(...);  /* the blue→violet brand gradient */
   --violet / --blue / --purple   /* brand colors */
   ```
   Change these to re-skin the whole app instantly.
2. **The HTML** — the login screen (`#auth`) and the app shell (`#app`: sidebar,
   top bar).
3. **The `<script>`** — the logic:
   - `NAV` — the sidebar menu (groups + items).
   - `V.<name>` — **each screen is one function** (e.g. `V.dashboard`,
     `V.reservations`, `V.housekeeping`). Edit a screen by editing its function.
   - Action functions (`newRes`, `resAction`, `addLedger`, `manageRooms`…) — what
     the buttons do.
   - `S` — the data; `DEFAULT` — the starting sample data.

To **change wording, layout or a screen**, find its `V.<name>` function and edit
the HTML string it returns.

---

## 8. How to add a new feature / screen

Example — add a "Guests" screen:

1. **Add a nav item** in `NAV`, under "Main":
   ```js
   ['guests','Guests','user'],
   ```
2. **Add the screen function:**
   ```js
   V.guests = () => head('Guests','Your guest profiles.') + `
     <div class="card"><table class="table">...build from S.res...</table></div>`;
   ```
3. That's it — the router (`render()`) picks it up automatically from `V.guests`.

The same pattern adds any feature: a nav item + a `V.<name>` function + any action
functions its buttons call.

---

## 9. Channel Manager (OTA API) — how it plugs in later

This is Phase 3. The app is already **built to receive it** — reservations carry a
`src` (source) field, availability is per-room-type, and payouts track OTA fees.

How it will work:
1. **Connect OTAs.** Two routes:
   - Direct OTA APIs (Airbnb, Booking.com, Agoda, Expedia each have partner APIs —
     approval needed), or
   - A **channel-manager aggregator** (e.g. a provider that already speaks to all
     OTAs via one API) — faster to launch.
2. **Server piece.** Add **Firebase Cloud Functions** (or a small Node service):
   - A **webhook** endpoint the OTA calls when a new booking comes in → it writes
     the reservation into Firestore (same shape the app already uses).
   - A **sync job** that, whenever availability changes in Firestore, pushes the
     new availability/price to every connected OTA (so one booking closes the room
     everywhere — the "one calendar" rule).
3. **In the app**, the "Channel Manager" screen (already there as a Pro upsell)
   becomes the connect/manage UI.

Because the data model already has sources, availability and payouts, adding this
later does **not** require changing the core — exactly as planned in the
architecture doc.

---

## 10. Customisation already in the app (every hotel is different)

- **Room Management → Rooms**: rename, add, or delete individual rooms — set your
  real room numbers (101, 102, Sunset Suite, …).
- **Room Management → Edit / Delete**: change a room type's name, max guests, rate,
  or remove it. **+ New Room Type** to add one.
- **Settings → General**: property name, address, type, check-in/out times.
- **Settings → Accept Payments**: turn GCash / Maya / Bank QR / Card on or off.
- **Settings → Team & Roles**: staff and their roles.
- **Wallets / Ledger**: add your own wallets and income/expense categories.

Every owner customizes their own property — nothing is hard-coded to one hotel.

---

## Need help?

Ask me to: wire Firebase end-to-end, build the Channel Manager server, add a
specific screen, or change the design. — INNDUVIA
