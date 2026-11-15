# UniSell Mobile

This is the Android/iOS React Native app, kept separate from the UniSell website and backend.

## Run locally

1. Install the project dependencies with `npm install`.
2. Set `EXPO_PUBLIC_API_URL` to the URL where the UniSell backend is reachable.
   - Android emulator: use `http://10.0.2.2:5000` for a backend running on the development computer.
   - Physical phone: use the computer's LAN IP (for example `http://192.168.1.20:5000`) and ensure the phone can reach that address.
   - Release build: use the deployed HTTPS backend URL.
3. Start Expo with `npm start`, then open the project on a device or emulator.

The app currently provides tenant sign-in, a dashboard summary, recent orders, session persistence using secure device storage, and sign-out. Superadmin screens and other web-only workflows are not included yet.

## Android APK

The app can be packaged as an Android APK for direct installation. A release build needs an Expo/EAS account, a production backend URL, and Android signing credentials. Keep the generated APK outside the source repository and link to it from the website Settings page after the release is tested.
