# MultiAI Hub for Android

Several AI chat accounts on one phone, each tab with its own login. Kotlin, Jetpack Compose and Android WebView profiles.

## Build

Needs JDK 17 or newer and the Android SDK (platform 35).

```powershell
.\gradlew.bat testDebugUnitTest assembleDebug
```

The APK is written to `app/build/outputs/apk/debug/app-debug.apk`. It needs Android 10 or newer and an up-to-date Android System WebView.

## What it does

- Separate cookies and site storage per account; duplicated tabs share a login
- Send one message to several accounts
- Prompt library (the desktop's built-in prompts plus your own)
- Capture a conversation and drop it into another account
- PIN lock, groups, text size, force dark pages
- Export and import the account list (desktop `accounts.json` format). Logins and PINs are not included.
- Forgot a PIN? **Forgot PIN?** on the locked tab signs that account out and removes the lock.

## Limits

- Google sign-in opens as a pop-up inside the tab. Google decides whether to accept each sign-in and may refuse one from an app. Email sign-in is the fallback; share an emailed link to MultiAI Hub to open it in a tab.
- Sending and capturing depend on each site's markup and can break when a site changes.
- The PIN only keeps casual users out. It does not encrypt anything.
- Downloads of `blob:` or `data:` links are not supported.
- Not ported from desktop: split view, compare, pipelines, usage monitor, snippets, context gauge.

## Design

Paper editorial: Fraunces and DM Sans on cream `#F4F0E6`, vermilion `#D9381E`. Both fonts are from `google/fonts` under the SIL Open Font License.
