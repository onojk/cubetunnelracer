#!/bin/bash
# Build Cube Tunnel Racer for Android.  ./build_app.sh        -> debug APK, installed on the connected phone
#                                        ./build_app.sh release -> signed .aab for Google Play (needs keystore.properties)
set -e
cd "$(dirname "$0")"
export ANDROID_HOME="$HOME/Android/Sdk"
echo "sdk.dir=$ANDROID_HOME" > local.properties
python3 ../mobile/build_www.py
rm -rf assetsroot && mkdir -p assetsroot && cp -r ../mobile/www assetsroot/www
[ -f app/src/main/res/mipmap-xxxhdpi/ic_launcher.png ] || python3 make_icon.py
if [ "$1" = release ]; then
  nice -n 19 ./gradlew --no-daemon bundleRelease
  ls -la app/build/outputs/bundle/release/
else
  nice -n 19 ./gradlew --no-daemon assembleDebug
  adb install -r app/build/outputs/apk/debug/app-debug.apk && adb shell am start -n com.onojk.cubetunnelracer/.MainActivity
fi
