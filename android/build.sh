set -eu
cd "$(dirname "$0")"
tools=$(find "$ANDROID_HOME/build-tools" -mindepth 1 -maxdepth 1 -type d | grep -E '/[0-9]+\.[0-9]+\.[0-9]+$' | sort -V |tail -1)
jar=$(find "$ANDROID_HOME/platforms" -name android.jar | grep -E '/android-[0-9]+/android.jar$'|sort -V|tail -1)
mkdir -p tmp/classes tmp/dex
java -m jdk.compiler/com.sun.tools.javac.Main -source 8 -target 8 -cp "$jar:tmp/nanohttpd.jar:tmp/nanohttpd-websocket.jar" -d tmp/classes Main.java Room.java
"$tools/d8" --min-api 26 --lib "$jar" --output tmp/dex tmp/classes/it/ritorno/lan/*.class tmp/*.jar
"$tools/aapt" package -f -M AndroidManifest.xml -S res -I "$jar" -A assets -F tmp/app.apk
(cd tmp/dex && zip -q ../app.apk classes.dex)
"$tools/zipalign" -f -p 4 tmp/app.apk tmp/aligned.apk
umask 077
if [ ! -f tmp/qr-test.p12 ]; then
 openssl rand -hex 24 > tmp/qr-pass
 keytool -genkeypair -keystore tmp/qr-test.p12 -alias test -storepass:file tmp/qr-pass -keyalg RSA -keysize 3072 -validity 3650 -dname "CN=Ritorno Test"
fi
"$tools/apksigner" sign --ks tmp/qr-test.p12 --ks-pass file:tmp/qr-pass --out Ritorno-Hotspot.apk tmp/aligned.apk
"$tools/apksigner" verify --verbose Ritorno-Hotspot.apk
sha256sum Ritorno-Hotspot.apk
