# CodeAtlas for Android (Flutter)

The phone app: today's plan, flashcard revision from your notes (works offline), notes and progress.
It talks to the same CodeAtlas API as the website. No code editing or solving here.

## Install

Download `codeatlas.apk` from the newest `app-v…` release on the [releases page](https://github.com/Hemant-Mhalsekar/CodeAtlas-DSA-Tracker-and-Notes/releases) (or **Settings → Phone app → Download APK** on the website) on your phone and open it. Android asks once to allow installs from your browser. New versions install over the old one.

Sign in with your email and password, or with a code from **Settings → Phone app** on the website (for Google accounts).

## Build

The APK is built by GitHub Actions (`.github/workflows/android-app.yml`):

- every push that changes `flutter_app/` runs `flutter analyze`, the tests and a release build (download it from the run's artifacts);
- pushing a tag `app-v<version>` (matching `version:` in `pubspec.yaml`) attaches `codeatlas.apk` to a GitHub release.

The `android/` folder isn't committed: the workflow runs `flutter create` to generate it for the current Flutter version, then `tool/patch_android.py` copies in `android_overlay/` (the home-screen widget, notification icon) and adds the permissions, notification receivers and desugaring that the plugins need. Run the same two commands to build locally.

**Signing.** Android only installs an update over an app signed with the same key. Add the repository secret `ANDROID_KEYSTORE_BASE64` (the keystore, base64-encoded; keep a copy of the file). Without it each build gets a random key and you'd have to uninstall before updating.

### Local build (optional)

```bash
cd flutter_app
flutter create --platforms=android --org dev.codeatlas --project-name codeatlas .
python3 tool/patch_android.py
flutter pub get
flutter run --dart-define=API_BASE=https://codeatlas-dsa-tracker-and-notes.vercel.app/api
```
