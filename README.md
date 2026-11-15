# UniSell Mobile

This is the Android/iOS React Native app, kept separate from the UniSell website and backend.

## Run locally

1. Install the project dependencies with `npm install`.
2. The app defaults to the deployed UniSell backend at `https://fyp-backend-wm6v.onrender.com`, so local testing does not require starting a backend or setting a port. To test against a different backend, set `EXPO_PUBLIC_API_URL` before starting Expo.
3. Start Expo with `npm start`, then open the project on a device or emulator.

The native app currently provides tenant and superadmin sign-in, secure session persistence, an expandable navigation drawer for Overview, Orders, Catalog, and Setup, with Profile and Settings anchored at the bottom. Help & support is available from Settings. The app also includes a tenant dashboard and recent orders, date-filtered reports with order and revenue charts, order search and batch dispatch, consignment creation, product search and basic create/edit/delete plus Shopify publishing, inventory quantity updates and manual sync, company create/edit/delete, store and carrier integration setup/activation/removal, carrier service setup/removal, superadmin tenant approval/rejection, appearance settings with a saved light/dark theme, and sign-out.

The mobile UI follows the website's visual system with the Outfit typeface, blue/indigo brand accents, neutral surfaces, and color-coded Lucide navigation icons.

This is an incremental native implementation, not complete browser-feature parity yet. Advanced product variant and listing controls, Daraz OAuth and publishing, bulk data cleanup and assignment, full profile/password/session security management, and support tickets are not yet available natively. Several profile and support actions also need backend endpoints before they can be implemented against the API.

## Android APK

The app can be packaged as an Android APK for direct installation. A release build needs an Expo/EAS account, a production backend URL, and Android signing credentials. Keep the generated APK outside the source repository and link to it from the website Settings page after the release is tested.
