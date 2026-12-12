"""Adds what CodeAtlas needs to the android/ folder that `flutter create` generates in CI.

- copies android_overlay/ (home-screen widget, notification icon, keep rules) into android/
- AndroidManifest.xml: app name, permissions, notification receivers, the widget receiver
- app/build.gradle.kts: compileSdk 37, core library desugaring (needed by flutter_local_notifications) and WorkManager (the widget's background refresh)

Run from flutter_app/ after `flutter create`. Fails loudly if the template changed shape.
"""
import re
import shutil
import sys


def fail(msg):
    sys.exit(f"patch_android.py: {msg}")


shutil.copytree("android_overlay", "android", dirs_exist_ok=True)

# ---- AndroidManifest.xml ----
p = "android/app/src/main/AndroidManifest.xml"
s = open(p).read()

permissions = [
    "android.permission.INTERNET",
    "android.permission.POST_NOTIFICATIONS",
    "android.permission.RECEIVE_BOOT_COMPLETED",
    "android.permission.SCHEDULE_EXACT_ALARM",
    "android.permission.RECORD_AUDIO",
    # Speech-to-text can use a Bluetooth headset's mic (normal permissions, no prompt).
    "android.permission.BLUETOOTH",
    "android.permission.BLUETOOTH_ADMIN",
]
missing = [x for x in permissions if x not in s]
if missing:
    lines = "".join(f'\n    <uses-permission android:name="{x}"/>' for x in missing)
    s, n = re.subn(r"(<manifest[^>]*>)", lambda m: m.group(1) + lines, s, count=1)
    if n != 1:
        fail("no <manifest> tag")

s, n = re.subn(r'android:label="[^"]*"', 'android:label="CodeAtlas"', s, count=1)
if n != 1:
    fail("no android:label")

if 'android:scheme="https"' not in s:
    s = s.replace(
        "<queries>",
        '<queries>\n        <intent>\n            <action android:name="android.intent.action.VIEW"/>\n            <data android:scheme="https"/>\n        </intent>',
        1,
    )

# Speech-to-text needs to see the phone's speech recognition service (Android 11+ package visibility).
if "android.speech.RecognitionService" not in s:
    s = s.replace(
        "<queries>",
        '<queries>\n        <intent>\n            <action android:name="android.speech.RecognitionService"/>\n        </intent>',
        1,
    )
    if "android.speech.RecognitionService" not in s:
        fail("no <queries> to add the speech service to")

receivers = """
        <receiver android:exported="false" android:name="com.dexterous.flutterlocalnotifications.ScheduledNotificationReceiver" />
        <receiver android:exported="false" android:name="com.dexterous.flutterlocalnotifications.ScheduledNotificationBootReceiver">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED"/>
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED"/>
                <action android:name="android.intent.action.QUICKBOOT_POWERON" />
                <action android:name="com.htc.intent.action.QUICKBOOT_POWERON"/>
            </intent-filter>
        </receiver>
        <receiver android:name=".CodeAtlasWidgetProvider" android:exported="true" android:label="CodeAtlas">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/codeatlas_widget_info" />
        </receiver>
"""
if "CodeAtlasWidgetProvider" not in s:
    if "</application>" not in s:
        fail("no </application>")
    s = s.replace("</application>", receivers + "    </application>", 1)

open(p, "w").write(s)

# ---- app/build.gradle.kts ----
p = "android/app/build.gradle.kts"
try:
    g = open(p).read()
except FileNotFoundError:
    fail(f"{p} not found (template now uses Groovy?)")

# flutter_local_notifications 23 is built against Android SDK 37, which can be newer than Flutter's default.
if "maxOf(flutter.compileSdkVersion" not in g:
    g, n = re.subn(r"compileSdk\s*=\s*flutter\.compileSdkVersion", "compileSdk = maxOf(flutter.compileSdkVersion, 37)", g, count=1)
    if n != 1:
        fail("no `compileSdk = flutter.compileSdkVersion` in app/build.gradle.kts")

if "isCoreLibraryDesugaringEnabled" not in g:
    g, n = re.subn(r"compileOptions\s*\{", "compileOptions {\n        isCoreLibraryDesugaringEnabled = true", g, count=1)
    if n != 1:
        fail("no compileOptions block in app/build.gradle.kts")
    g += '\ndependencies {\n    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.4")\n}\n'
# The widget refreshes itself in the background with WorkManager (WidgetRefreshWorker.kt).
# Same version home_widget uses, so there's only one copy.
if "androidx.work:work-runtime" not in g:
    g += '\ndependencies {\n    implementation("androidx.work:work-runtime-ktx:2.11.2")\n}\n'
open(p, "w").write(g)

print("Android project patched.")
