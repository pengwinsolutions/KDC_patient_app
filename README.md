# KDC+ Patient

The patient app for KDC+:
- **Care:** finding doctors, booking consultations, appointments and the waiting room, prescriptions.
- **Shopping:** medicines with prescription upload, lab tests with home collection, lab reports.
- **Account:** family members and medical records, payments, KDC+ Plus membership, notifications and support.

It's a bare React Native CLI app (no Expo) for Android and iOS, ported from the KDC+ blueprint.

## Run

```bash
npm install
cd ios && pod install && cd ..   # iOS only
npm start                        # Metro
npm run android                  # or: npm run ios
```

## Live or demo

`src/services/config.ts` decides, per build:

- **Live** (`useMock: false`, the default): set `baseUrl` to the KDC+ backend's API root, e.g. `https://api.kdcplus.com/api/v1`. Patients sign in with their mobile number and a 6-digit SMS code. The first sign-in creates the account, and the patient then completes their profile (consent is required).
- **Demo** (`useMock: true`): the original prototype, with seeded data on its fixed date (5 Oct 2025) and a prefilled sign-in. Never use it with real patients.

## Where things live

| Path | What |
| --- | --- |
| `src/services/config.ts` | Live or demo, and the backend address |
| `src/services/index.ts` | The services switch: `services/live/*` (backend) or the mock services |
| `src/services/live/http.ts` | Calls the backend and throws `ServiceError` (`services/errors.ts`) with the server's message and field. Refreshes an expired access token once (one refresh at a time) and ends the session once when it can't continue, never on an outage. Uploads with progress |
| `src/services/live/sync*.ts` | Loads the stores from the backend, after sign-in and on every launch, and clears them on sign-out. The areas: care (doctors, appointments, prescriptions), commerce (catalogue, orders, reports), account (family, medical, addresses, records, notifications, settings), money (membership, payments) |
| `src/services/live/holds.ts`, `flows-*.ts` | Checkout: the server creates and prices the purchase, then it's paid through Cashfree checkout (`flows-payment.ts`, `checkout.ts`) |
| `src/store/secure.ts` | The refresh token in the iOS Keychain / Android Keystore (`react-native-keychain`) |
| `src/store/storage.ts` | Live: only the session store persists, holding nothing but "intro seen". Everything about the patient stays in memory |

## Live mode

How live builds behave, following the backend's rules:

- **Session:**
  - The refresh token lives in the Keychain / Keystore (after first unlock, this device only). The access token is never written to disk.
  - Launching restores the session and reloads everything; an outage shows "Try again" and never signs out.
  - *Log out* ends the session on the server and clears everything from the phone.
  - *Delete account* confirms with an SMS code, then erases the account on the server.
- **Doctors and booking:**
  - Doctors, specialties, reviews and saved doctors come from the directory.
  - Dates and slots are the doctor's real availability, and the server refuses a slot someone has just taken.
  - Cancelling shows the server's quote (free, or a late fee and refund).
- **Consultations:** the waiting room joins and follows the session on the server. Video and audio calls run on **VideoSDK** (`@videosdk.live/react-native-sdk`, `src/call/LiveCall.tsx`; Jest uses the stand-in in `test-support/videosdk.tsx`). Without VideoSDK credentials from the server (none, or another provider) the waiting room says calls aren't available and still follows the session.
- **Payments:**
  - The server creates the purchase (appointment, order, lab booking or KDC+ Plus subscription), which holds the slot or stock and prices it. The patient pays that total in Cashfree checkout (UPI, cards, netbanking, wallets), and the server verifies it.
  - There's no card form in the app. Medicines can be paid on delivery, and lab tests at collection.
  - A closed Checkout keeps the purchase on hold, so retrying pays the same one.
- **Pharmacy and lab tests:**
  - The catalogue, stock and prices come from the server.
  - Prescription medicines need a KDC+ prescription or an uploaded photo; the server says what isn't covered.
  - Orders and bookings show the server's stages.
  - Lab reports show their results; report files, invoices and documents open through `src/flows/files.ts` (images in the app, PDFs in the iOS share sheet; on Android the browser downloads them from a 5-minute link, `POST patient/download-links`).
  - Unpaid online orders and lab bookings offer "Complete payment" while the server holds them; tests and medicine orders can be for a family member.
- **KDC+ Plus subscription** (`membership` module): plans, subscriber rates and savings come from the server, so displayed subscriber prices match the bills. Auto-renew is only a saved preference, because recurring billing isn't built.
- **Account:** family, medical info, addresses, the health timeline, notifications, settings (saved on the server) and support tickets (My tickets: threads and replies).
- **Public config** (`GET /config/public?app=patient`, `src/store/appConfig.ts`): loaded on launch and on return to the foreground. It hides switched-off features and cash payment, and sets the OTP length and the support line. Below `minVersion`, or during maintenance, `AppGate` blocks the app. If the config can't load, the defaults apply. `package.json`'s version is the app version it compares, so keep it in step with the native versions.
- **Not yet:**
  - push notifications (needs the KDC+ Firebase files)
  - profile, family and doctor photos (need authenticated image loading)
  - PDF prescription upload (no document picker installed)
  - the delivery and home-collection fees before ordering (not in the public settings)
  - distance-based doctor search (the app doesn't ask for location)

## Native setup

- **Cashfree:** `react-native-cashfree-pg-sdk` 3.0.0 (web checkout, `doWebPayment`) is set up for both platforms (proguard keep rules; iOS UPI query schemes in Info.plist). The public config's `payments` (null: no online payments) gates "Pay online".
  - iOS: its pod, plus `LSApplicationQueriesSchemes` (tez, phonepe, paytmmp) in `Info.plist` so UPI apps open.
  - Android: its ProGuard rules are in `android/app/proguard-rules.pro`.
- **Keychain:** `react-native-keychain` 11.0.0.

## Tests

`npm test` runs in demo mode: the stores, flows, payments, search, validation, and a render of every screen.

The live contract tests in `__tests__/live/` run the app's own stores and flows on a running backend:

| Suite | What it covers |
| --- | --- |
| `core` | SMS sign-in, onboarding, session restore, logout |
| `care` and `care-screens` | Search, doctor detail and slots, booking, reschedule, cancel, the waiting room, prescriptions, feedback; screens render blank, then the server's data |
| `commerce` | Medicines and tests, labs and slots, cash-on-delivery and prescription orders, lab bookings, stages, reports |
| `account` | Family, medical, addresses, settings, timeline, notifications, support, account deletion |
| `money` | A KDC+ Plus subscription through Cashfree checkout (a cancelled payment and its retry), history and summary, UPI ids, a consultation and pharmacy orders through checkout, ending the subscription |

They're skipped unless `PATIENT_LIVE_URL` and `PATIENT_DATA` are set; see `test-support/live.ts`. The data file comes from the backend test kit.
