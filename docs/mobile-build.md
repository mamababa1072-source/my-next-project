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

## iOS project

The complete Xcode project is in `ios/App/App.xcodeproj`. Configure signing in Xcode or through
GitHub Actions secrets:

| Secret | Purpose |
| --- | --- |
| `IOS_P12_BASE64` | Base64-encoded distribution `.p12` certificate |
| `IOS_P12_PASSWORD` | `.p12` certificate password |
| `IOS_PROVISIONING_PROFILE_BASE64` | Base64-encoded distribution provisioning profile |
| `IOS_PROVISIONING_PROFILE_NAME` | Provisioning profile name |
| `IOS_TEAM_ID` | Apple Developer Team ID |

The iOS workflow always validates and builds an unsigned simulator project. It creates and uploads an
App Store IPA only when all signing secrets are present. No Apple certificate or provisioning profile
was available in this environment, so an IPA cannot be truthfully claimed as signed here.

## GitHub Actions

- `.github/workflows/android.yml`
- `.github/workflows/ios.yml`

The Android workflow installs dependencies, builds the web app, synchronizes Capacitor, builds the
Debug APK, and uploads `android/app/build/outputs/apk/debug/app-debug.apk` as the
`ELU-XEE-STORE-APK` artifact. The iOS workflow validates the Xcode project and creates a signed IPA
when Apple signing assets are configured.

## Native settings

- Android application ID: `com.eluxee.store`
- iOS bundle identifier: `com.eluxee.store`
- Application name: `ELU_XEE STORE`
- Deep link scheme: `com.eluxee.store://`
- HTTPS domain deep link: `https://x88vql69im.dev.onappjet.com`
- API base for native builds: `https://x88vql69im.dev.onappjet.com`

Push notification provisioning also requires platform credentials:

- Android: `google-services.json` and Firebase Cloud Messaging configuration
- iOS: push entitlement and Apple Push Notifications credentials
