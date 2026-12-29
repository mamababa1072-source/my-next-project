# ELU_XEE STORE mobile builds

The website, Android app, and iOS app use the same Express API and Supabase project:
`https://xdrywirntthvohrvflqs.supabase.co`.

The native apps contain no Supabase service-role key or admin password. They authenticate through the
existing backend, store a native session locally, and send the bearer token to the API. Catalog,
orders, accounts, coupons, reviews, payments, and admin changes remain shared.

## Local Android build

Requirements: Node 24, JDK 21, Android SDK 36. Capacitor CLI 9 requires Node 24 or newer, and
Capacitor Android 9 compiles with Java 21.

```bash
npm ci
npm run android:debug
npm run android:release
```

The generated artifacts are:

- `android/app/build/outputs/apk/debug/app-debug.apk`
- `android/app/build/outputs/apk/release/app-release.apk`

The release APK is signed only when Android signing environment variables are configured.

### Android signing

Create or obtain an Android keystore, then configure the GitHub Actions secrets:

| Secret | Purpose |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Base64-encoded `.jks` or `.keystore` file |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | Signing key alias |
| `ANDROID_KEY_PASSWORD` | Signing key password |

The workflow never writes secret values to logs.

## iOS project — unsigned only

The iOS workflow validates the simulator target, builds an iOS device app with code signing disabled,
and packages it as `ELU-XEE-STORE.ipa` in the `ELU-XEE-STORE-IPA` artifact. The workflow runs on
GitHub's `macos-latest` runner and checks that the bundle ID is `com.eluxee.store`, the executable and
compiled assets exist, and no code signature or provisioning profile was added. This IPA has no
distribution signature and cannot be installed on an iPhone until you sign it. The iOS build does not
load certificates, provisioning profiles, or GitHub signing secrets and does not invoke a signing or
export step. Use Node 24 because Capacitor CLI 9 requires it. The full Xcode project remains at
`ios/App/App.xcodeproj` for your later signing in Xcode or E-Sign.

## GitHub Actions

- `.github/workflows/android.yml`
- `.github/workflows/ios.yml`

The Android workflow installs dependencies, builds the web app, synchronizes Capacitor, builds the
Debug APK, and uploads `android/app/build/outputs/apk/debug/app-debug.apk` as the
`ELU-XEE-STORE-APK` artifact. The iOS workflow builds and validates the unsigned iPhone app and
uploads the correctly structured IPA as `ELU-XEE-STORE-IPA`; it performs no app signing.

## Native settings

- Android application ID: `com.eluxee.store`
- iOS bundle identifier: `com.eluxee.store`
- Application name: `ELU_XEE STORE`
- Deep link scheme: `com.eluxee.store://`
- HTTPS domain deep link: `https://x88vql69im.dev.onappjet.com`
- API base for native builds: `https://x88vql69im.dev.onappjet.com`
- Native `fetch` and `XMLHttpRequest` use CapacitorHttp on iOS and Android, so API requests use
  native networking and are not blocked by WebView CORS preflight behavior.

Push notification provisioning also requires platform credentials:

- Android: `google-services.json` and Firebase Cloud Messaging configuration
- iOS: push entitlement and Apple Push Notifications credentials
