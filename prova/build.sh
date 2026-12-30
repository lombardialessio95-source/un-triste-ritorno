set -eu
cd "$(dirname "$0")"
mkdir -p tmp
for a in nanohttpd nanohttpd-websocket; do
 test -f tmp/$a.jar || curl -fsSL "https://repo.maven.apache.org/maven2/org/nanohttpd/$a/2.3.1/$a-2.3.1.jar" -o tmp/$a.jar
done
test -f tmp/core.jar || curl -fsSL https://repo.maven.apache.org/maven2/com/google/zxing/core/3.5.3/core-3.5.3.jar -o tmp/core.jar
sha256sum -c <<'CHECK'
de864c47818157141a24c9acb36df0c47d7bf15b7ff48c90610f3eb4e5df0e58  tmp/nanohttpd.jar
8f81a852052b62dee7bb85c232e367369c3ac25fbc59fb62151e56a31aa3bb8a  tmp/nanohttpd-websocket.jar
8d8064c1636fdaef7189dd9055c7d59950a8940a12f2293956446ec3c109fd82  tmp/core.jar
CHECK
java -m jdk.compiler/com.sun.tools.javac.Main -cp 'tmp/nanohttpd.jar:tmp/nanohttpd-websocket.jar' -d tmp Probe.java LocalTest.java
tools=$(find "$ANDROID_HOME/build-tools" -mindepth 1 -maxdepth 1 -type d | grep -E '/[0-9]+\.[0-9]+\.[0-9]+$' | sort -V |tail -1)
jar=$(find "$ANDROID_HOME/platforms" -name android.jar | grep -E '/android-[0-9]+/android.jar$'|sort -V|tail -1)
mkdir -p tmp/classes tmp/dex
java -m jdk.compiler/com.sun.tools.javac.Main -source 8 -target 8 -cp "$jar:tmp/core.jar:tmp/nanohttpd.jar:tmp/nanohttpd-websocket.jar" -d tmp/classes Main.java Probe.java
"$tools/d8" --min-api 26 --lib "$jar" --output tmp/dex tmp/classes/it/ritorno/testrete/*.class tmp/*.jar
"$tools/aapt" package -f -M AndroidManifest.xml -I "$jar" -A assets -F tmp/app.apk
(cd tmp/dex && zip -q ../app.apk classes.dex)
"$tools/zipalign" -f -p 4 tmp/app.apk tmp/aligned.apk
umask 077
if [ ! -f tmp/qr-test.p12 ]; then
 openssl rand -hex 24 > tmp/qr-pass
 keytool -genkeypair -keystore tmp/qr-test.p12 -alias test -storepass:file tmp/qr-pass -keyalg RSA -keysize 3072 -validity 3650 -dname "CN=Ritorno Test"
fi
"$tools/apksigner" sign --ks tmp/qr-test.p12 --ks-pass file:tmp/qr-pass --out tmp/Prova-collegamento.apk tmp/aligned.apk
"$tools/apksigner" verify --verbose tmp/Prova-collegamento.apk
sha256sum tmp/Prova-collegamento.apk
