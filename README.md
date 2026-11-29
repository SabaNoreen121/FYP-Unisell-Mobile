# UniSell Mobile

This is the Android/iOS React Native app, kept separate from the UniSell website and backend.

## Run locally

1. Install the project dependencies with `npm install`.
2. The app defaults to the deployed UniSell backend at `https://fyp-backend-wm6v.onrender.com`, so local testing does not require starting a backend or setting a port. To test against a different backend, set `EXPO_PUBLIC_API_URL` before starting Expo.
3. Start Expo with `npm start`, then open the project on a device or emulator.

The native app provides tenant and superadmin sign-in with secure, expiring sessions and server-side sign-out, an expandable navigation drawer for Overview, Orders, Catalog, and Setup, with Profile and Settings anchored at the bottom. It includes a tenant dashboard and reports, order search and batch dispatch, consignment creation and label sharing, dispatched-order tracking, product create/edit/delete and AI listing generation, image uploads, variants, store targeting, Daraz category fields and publishing, Shopify publishing, inventory updates and sync, company management, store and carrier integration setup, carrier services, superadmin tenant approval, and orphaned-data cleanup and order assignment.

Profile and support features include editable account details, avatar and password changes, email verification, active-session revocation, searchable FAQs and task guides, image/PDF support-ticket attachments, ticket replies, and a superadmin support inbox. Settings include system/light/dark appearance, accent colors, heading-size controls, and sign-out. The mobile UI follows the website's visual system with the Outfit typeface, blue/indigo brand accents, neutral surfaces, and color-coded Lucide navigation icons.

This is not yet complete browser-feature parity. The public marketing and sign-up pages are intentionally outside the signed-in workspace scope. Remaining differences include some website table filters, bulk operations, detailed editing of existing integrations, the downloadable user manual, and some typography controls.

Daraz's native OAuth flow uses the `unisell://` callback scheme. The backend must be deployed with a stable, secret `JWT_SECRET` shared by all backend instances. Rebuild and reinstall the native app after adding the callback scheme or native modules; an existing installed build will not recognize the callback or the document picker.

## Android APK

The app can be packaged as an Android APK for direct installation. A release build needs an Expo/EAS account, a production backend URL, and Android signing credentials. Keep the generated APK outside the source repository and link to it from the website Settings page after the release is tested.
