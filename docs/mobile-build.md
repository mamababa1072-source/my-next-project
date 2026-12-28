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

The iOS workflow validates the simulator target, builds an iOS device app with code signing disabled,
and packages it as `ELU-XEE-STORE-IPA-UNSIGNED`. This IPA is only a build artifact: it has no
distribution signature or provisioning profile and cannot be installed on a device. A separate
signed App Store IPA is generated only when all signing secrets are configured. Use Node 24 for the
iOS workflow because the Capacitor CLI 9 toolchain requires it.

### Obtaining Apple signing assets

1. Enroll in the Apple Developer Program and create an explicit App ID for `com.eluxee.store`.
2. In Certificates, Identifiers & Profiles, create an Apple Distribution certificate and export its
   private key as a password-protected `.p12`.
3. Create an App Store provisioning profile for that App ID and distribution certificate, then
   download the `.mobileprovision` profile. The workflow exports for App Store distribution.
4. Base64-encode both files without line breaks. On macOS:

   ```bash
   base64 -i distribution.p12 | tr -d '\n'
   base64 -i profile.mobileprovision | tr -d '\n'
   ```

5. In GitHub, open **Settings → Secrets and variables → Actions → New repository secret** and add
   `IOS_P12_BASE64`, `IOS_P12_PASSWORD`, `IOS_PROVISIONING_PROFILE_BASE64`,
   `IOS_PROVISIONING_PROFILE_NAME`, and `IOS_TEAM_ID`. Do not paste these values into issues,
   workflow files, or logs.
6. Run **Actions → iOS → Run workflow** on `appjet`. The `ELU-XEE-STORE-IPA` artifact is signed for
   App Store distribution; it should be installed through TestFlight/App Store processing, not by
   treating the unsigned IPA as installable.

## GitHub Actions

- `.github/workflows/android.yml`
- `.github/workflows/ios.yml`

The Android workflow installs dependencies, builds the web app, synchronizes Capacitor, builds the
Debug APK, and uploads `android/app/build/outputs/apk/debug/app-debug.apk` as the
`ELU-XEE-STORE-APK` artifact. The iOS workflow validates the Xcode project and uploads an unsigned
IPA for inspection; it additionally creates a signed IPA when Apple signing assets are configured.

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
