set -eu
cd "$(dirname "$0")"
mkdir -p tmp
for a in nanohttpd nanohttpd-websocket; do
  test -f tmp/$a.jar || curl -fsSL "https://repo.maven.apache.org/maven2/org/nanohttpd/$a/2.3.1/$a-2.3.1.jar" -o tmp/$a.jar
done
sha256sum -c <<'CHECK'
de864c47818157141a24c9acb36df0c47d7bf15b7ff48c90610f3eb4e5df0e58  tmp/nanohttpd.jar
8f81a852052b62dee7bb85c232e367369c3ac25fbc59fb62151e56a31aa3bb8a  tmp/nanohttpd-websocket.jar
CHECK
java -m jdk.compiler/com.sun.tools.javac.Main -cp 'tmp/nanohttpd.jar:tmp/nanohttpd-websocket.jar' -d tmp Room.java LocalTest.java
node prepare.mjs
