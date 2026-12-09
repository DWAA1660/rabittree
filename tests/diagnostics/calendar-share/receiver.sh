#!/usr/bin/env bash
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
out="$RUNNER_TEMP/calendar-receiver"
mkdir -p "$out/classes" "$out/dex"
platform="$ANDROID_HOME/platforms/android-35/android.jar"
bins="$ANDROID_HOME/build-tools/35.0.0"
javac --release 8 -classpath "$platform" -d "$out/classes" "$here/ReceiverActivity.java"
"$bins/d8" --min-api 28 --lib "$platform" --output "$out/dex" "$out/classes/fixture/calendar/ReceiverActivity.class"
"$bins/aapt2" link -o "$out/unpacked.apk" --manifest "$here/AndroidManifest.xml" -I "$platform"
(cd "$out/dex" && zip -q "$out/unpacked.apk" classes.dex)
"$bins/zipalign" -f 4 "$out/unpacked.apk" "$out/aligned.apk"
keytool -genkeypair -noprompt -keystore "$out/test.jks" -storepass fixtureonly -keypass fixtureonly \
  -alias calendarfixture -dname 'CN=Disposable calendar share fixture' -keyalg RSA -keysize 2048 -validity 2
"$bins/apksigner" sign --ks "$out/test.jks" --ks-pass pass:fixtureonly --key-pass pass:fixtureonly \
  --out "$out/signed.apk" "$out/aligned.apk"
"$bins/apksigner" verify "$out/signed.apk"
