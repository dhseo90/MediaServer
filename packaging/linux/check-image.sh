#!/bin/sh
# 파일 용도: 최종 파일시스템의 로더·플러그인만 검사한다. 서버나 미디어 파이프라인을 기동하지 않는다.
set -eu
report=/usr/share/doc/mediaserver
export GST_REGISTRY_1_0=/tmp/mediaserver-build-registry.bin
ldd /usr/local/bin/media_server > "$report/linked-libraries"
sdk=${MEDIA_SERVER_NATIVE_MEMORY_PREFIX:-}
if [ -n "$sdk" ]; then
    whep="$sdk/lib/gstreamer-1.0/libgstwebrtchttp.so"
    ort="$sdk/lib/libonnxruntime.so.1.25.0"
    cmp /usr/local/bin/media_server.native-sdk "$report/native-sdk-readback"
    test "$(command -v gst-inspect-1.0)" = "$sdk/bin/gst-inspect-1.0"
else
    whep=/opt/whep/libgstwebrtchttp.so
    ort=/opt/ort/lib/libonnxruntime.so.1.25.0
fi
ldd "$whep" >> "$report/linked-libraries"
gst-inspect-1.0 --version > "$report/gstreamer-version"
grep -Fx 'GStreamer 1.28.1' "$report/gstreamer-version"
for element in h264parse mp4mux; do
    gst-inspect-1.0 "$element" > "/tmp/$element.info"
    grep -Eq '^[[:space:]]+Version[[:space:]]+1\.28\.1$' "/tmp/$element.info"
    case "$element" in h264parse) plugin=videoparsersbad;; mp4mux) plugin=isomp4;; esac
    grep -Eq "^[[:space:]]+Name[[:space:]]+$plugin$" "/tmp/$element.info"
    rm "/tmp/$element.info"
done
native_elements=
if [ -n "$sdk" ]; then native_elements=whipsink; fi
for element in $native_elements h264parse mp4mux h265parse rtspsrc webrtcbin whepsrc nicesink nicesrc \
    dtlssrtpenc srtpenc rtph264pay rtph265pay qtmux qtdemux jpegenc jpegdec \
    avdec_h264 avdec_h265 x264enc x265enc avenc_aac decodebin uridecodebin appsrc appsink; do
    gst-inspect-1.0 "$element" > /tmp/mediaserver-element.info
    if [ -n "$sdk" ]; then
        file=$(awk '$1 == "Filename" {print $2}' /tmp/mediaserver-element.info)
        ldd "$file" >> "$report/linked-libraries"
        case "$(readlink -f "$file")" in "$sdk"/lib/gstreamer-1.0/*) ;; *) exit 1;; esac
    fi
    echo "$element" >> "$report/gstreamer-elements"
done
if [ -n "$sdk" ]; then
    awk -v prefix="$sdk/" '$1 ~ /^lib(gst|nice[.]|onnxruntime|ms_native_memory[.]|av(codec|util|format|filter|device)[.]|sw(scale|resample)[.])/ && ($2 != "=>" || index($3,prefix) != 1) { bad=1 } END { exit bad }' "$report/linked-libraries"
fi
if grep -F 'not found' "$report/linked-libraries"; then exit 1; fi
dpkg-query -W -f='${binary:Package}\t${Version}\t${Architecture}\n' > "$report/debian-packages"
rm -f "$GST_REGISTRY_1_0" /tmp/mediaserver-element.info
sha256sum /usr/local/bin/media_server "$ort" "$whep"

