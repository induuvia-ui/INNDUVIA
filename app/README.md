# INNDUVIA — Hotel PMS

The all-in-one hotel management system for Philippine hotels, resorts and
serviced apartments. Reservations, front desk, housekeeping, billing, finance and
OTA sync — in one place.

## Quick start

1. **Open `index.html`** in any browser. That's it — the app runs fully in demo
   mode (data saves in your browser). Sign in with any email + password.

2. **Go live (cloud + multi-user):** follow `SETUP_AND_BACKEND.md`
   → create a free Firebase project, paste your keys into `firebase-config.js`,
   and deploy to Vercel. ~15 minutes.

## What works

Login (email + password), dashboard, reservations (create / check-in / check-out /
pay), calendar, room management (add/edit/delete types, rename/add/delete rooms),
housekeeping board, availability, supplies, reports (occupancy, income & expenses),
finance (wallets, transfers, ledger, OTA payouts), settings, activity log. All
changes save automatically.

## Files

- `index.html` — the whole app
- `assets/` — logo
- `firebase-config.example.js` — backend keys template
- `SETUP_AND_BACKEND.md` — full backend, storage, deploy, customisation & Channel
  Manager guide
- `vercel.json` — Vercel deploy config

Built by INNDUVIA · for Philippine hospitality.
