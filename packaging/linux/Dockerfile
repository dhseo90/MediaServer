ARG MEDIA_SDK_PROFILE=stock
FROM debian:sid-20260223-slim@sha256:30128782ec2a5b0595723b21ee6be29adc2959a97fbff2b7cf5f582d28a5464b AS base
ARG TARGETARCH
RUN case "$TARGETARCH" in amd64|arm64) test "$(dpkg --print-architecture)" = "$TARGETARCH";; *) exit 1;; esac
COPY packaging/linux/apt-packages.sh /usr/local/libexec/mediaserver-apt

RUN printf '%s\n' 'Acquire::By-Hash "no";' > /etc/apt/apt.conf.d/80mediaserver-offline

FROM base AS system
RUN --mount=from=vendor,source=debian,target=/repo,readonly sh /usr/local/libexec/mediaserver-apt runtime install

FROM base AS build-system
ARG TARGETARCH
ARG BUILD_JOBS=4
RUN --mount=from=vendor,source=debian,target=/repo,readonly sh /usr/local/libexec/mediaserver-apt build install
FROM build-system AS build
RUN --mount=from=vendor,source=ort.zip,target=/tmp/ort.zip \
    echo '15b4963111e4095e99f4556e55b9b4b2a22aa494c42d0ece510376af8365c07013b42b5a2bdc792ced3071877d2c2adb12a65efb9fbf7c2cbd2e0550a933cb20  /tmp/ort.zip' | sha512sum -c - && \
    case "$TARGETARCH" in amd64) rid=x64;; arm64) rid=arm64;; *) exit 1;; esac && \
    mkdir -p /opt/ort/include /opt/ort/lib /opt/ort/notices && \
    unzip -j /tmp/ort.zip 'build/native/include/*.h' -d /opt/ort/include && \
    unzip -j /tmp/ort.zip "runtimes/linux-$rid/native/*.so" -d /opt/ort/lib && \
    unzip -j /tmp/ort.zip LICENSE ThirdPartyNotices.txt -d /opt/ort/notices && \
    mv /opt/ort/lib/libonnxruntime.so /opt/ort/lib/libonnxruntime.so.1.25.0 && \
    ln -s libonnxruntime.so.1.25.0 /opt/ort/lib/libonnxruntime.so.1 && ln -s libonnxruntime.so.1 /opt/ort/lib/libonnxruntime.so
WORKDIR /src
COPY CMakeLists.txt ./
COPY src/ src/
COPY include/ include/
COPY frontend/ frontend/
COPY packaging/frontend/ packaging/frontend/
RUN cmake -S . -B /build -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_FLAGS_RELEASE=-O2 \
      -DMEDIA_SERVER_REQUIRE_FULL_PROFILE=ON -DMEDIA_SERVER_USE_GSTREAMER=ON -DMEDIA_SERVER_USE_ONNXRUNTIME=ON \
      -DMEDIA_SERVER_USE_SIGLIP2=ON -DMEDIA_SERVER_ENABLE_YOUTUBE_SOURCE=OFF \
      -DMEDIA_SERVER_SENTENCEPIECE_ROOT=/usr -DMEDIA_SERVER_ONNXRUNTIME_ROOT=/opt/ort && \
    cmake --build /build --parallel "$BUILD_JOBS" && readelf -h /build/media_server && \
    sha256sum /build/media_server /build/libmedia_server_runtime.a > /build/link-sha256 && cat /build/link-sha256

COPY packaging/linux/vendor_crates.py /tmp/vendor_crates.py
RUN --mount=from=vendor,source=crates,target=/locked-crates,readonly --mount=from=vendor,source=whep.crate,target=/tmp/whep.crate \
    echo 'c3ca46357f2097dbcfc0915b01b49d3fbe5cc5bee9e4450eb49d7d7adb900e43  /tmp/whep.crate' | sha256sum -c - && \
    mkdir /whep && tar xzf /tmp/whep.crate -C /whep --strip-components=1 && cd /whep && \
    echo 'fafdb92dc60b31aaaa2f4cf1a27f244c26e6bf3d2a13dc1a13459da35892dd7e  Cargo.lock' | sha256sum -c - && \
    python3 -B /tmp/vendor_crates.py /whep/Cargo.lock /locked-crates /whep/vendor && \
    mkdir -p .cargo && printf '%s\n' '[source.crates-io]' 'replace-with="offline"' '[source.offline]' 'directory="/whep/vendor"' > .cargo/config.toml && \
    cargo build --release --offline --locked --jobs "$BUILD_JOBS" && mkdir -p /opt/whep && \
    cp target/release/libgstwebrtchttp.so /opt/whep/ && cp Cargo.toml Cargo.lock /opt/whep/ && cp /usr/share/common-licenses/MPL-2.0 /opt/whep/

FROM system AS runtime-stock
COPY --from=build /opt/ort/lib/ /opt/ort/lib/
COPY --from=build /opt/ort/notices/ /usr/share/doc/mediaserver/onnxruntime/
COPY --from=build /opt/whep/ /opt/whep/
COPY --from=build /build/media_server /usr/local/bin/media_server
COPY --from=build /src/frontend/THIRD_PARTY_NOTICES.txt /usr/share/doc/mediaserver/frontend/THIRD_PARTY_NOTICES.txt
COPY --from=build /build/link-sha256 /usr/share/doc/mediaserver/link-sha256
ENV GST_PLUGIN_PATH_1_0=/opt/whep
RUN echo /opt/ort/lib > /etc/ld.so.conf.d/mediaserver-ort.conf

FROM build-system AS native-configured
# Install the package owners obtained from the qualified private SDK's ELF closure.
RUN --mount=from=vendor,source=debian,target=/repo,readonly --mount=from=vendor,source=native-runtime-packages,target=/tmp/sdk-packages,readonly \
    test -s /tmp/sdk-packages && \
    printf '%s\n' 'deb [check-valid-until=no by-hash=no signed-by=/usr/share/keyrings/debian-archive-keyring.gpg] file:/repo sid main' > /etc/apt/sources.list && \
    apt-get -o APT::Update::Error-Mode=any -o Acquire::Languages=none update && \
    xargs apt-get -y --no-install-recommends install < /tmp/sdk-packages && \
    rm -f /etc/apt/sources.list && rm -rf /var/lib/apt/lists/*
ARG TARGETARCH
ARG BUILD_JOBS=4
ARG NATIVE_SDK_SHA256
# 이 입력은 /opt/mediaserver-sdk 설치 위치로 빌드한 Linux 사설 SDK의 승인된 전체 tar다.
RUN --mount=from=vendor,source=native-sdk.tar,target=/tmp/native-sdk.tar,readonly \
    test "$TARGETARCH" = amd64 && test "${#NATIVE_SDK_SHA256}" = 64 && \
    echo "$NATIVE_SDK_SHA256  /tmp/native-sdk.tar" | sha256sum --check --strict - && \
    mkdir -p /opt/mediaserver-sdk && tar -xf /tmp/native-sdk.tar -C /opt/mediaserver-sdk --no-same-owner && \
    test -s /opt/mediaserver-sdk/lib/pkgconfig/nice.pc && test -s /opt/mediaserver-sdk/lib/pkgconfig/libonnxruntime.pc && \
    test -s /opt/mediaserver-sdk/lib/mediaserver-girepository/Gst-1.0.typelib && \
    test -s /opt/mediaserver-sdk/lib/mediaserver-girepository/GstWebRTC-1.0.typelib && \
    echo /opt/mediaserver-sdk/lib > /etc/ld.so.conf.d/00-mediaserver-sdk.conf && ldconfig
RUN --mount=from=vendor,source=debian,target=/repo,readonly \
    printf '%s\n' 'deb [check-valid-until=no by-hash=no signed-by=/usr/share/keyrings/debian-archive-keyring.gpg] file:/repo sid main' > /etc/apt/sources.list && \
    apt-get -o APT::Update::Error-Mode=any -o Acquire::Languages=none update && \
    apt-get -y --no-install-recommends install libunwind-dev=1.8.1-0.2 libdw-dev=0.194-1 libelf-dev=0.194-1 && \
    rm /etc/apt/sources.list && rm -rf /var/lib/apt/lists/*
COPY probe.py /tmp/mediaserver-probe.py
COPY CMakeLists.txt /src/CMakeLists.txt
COPY src/ /src/src/
COPY include/ /src/include/
COPY frontend/ /src/frontend/
COPY packaging/frontend/ /src/packaging/frontend/
COPY packaging/native-memory/ /src/packaging/native-memory/
ENV MEDIA_SERVER_NATIVE_MEMORY_PREFIX=/opt/mediaserver-sdk
RUN test "$(cat /sys/fs/cgroup/memory.max)" = 6442450944 && test "$(cat /sys/fs/cgroup/memory.swap.max)" = 0 && cmake -S /src -B /build -G Ninja -DCMAKE_EXPORT_COMPILE_COMMANDS=ON -DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_FLAGS_RELEASE=-O2 \
      -DMEDIA_SERVER_REQUIRE_FULL_PROFILE=ON -DMEDIA_SERVER_USE_GSTREAMER=ON -DMEDIA_SERVER_USE_ONNXRUNTIME=ON \
      -DMEDIA_SERVER_USE_SIGLIP2=ON -DMEDIA_SERVER_ENABLE_YOUTUBE_SOURCE=OFF -DMEDIA_SERVER_SENTENCEPIECE_ROOT=/usr && \
    python3 /tmp/mediaserver-probe.py
FROM native-configured AS native-build
RUN cmake --build /build --parallel "$BUILD_JOBS" -- -k 0 && readelf -h /build/media_server && \
    sha256sum /build/media_server /build/libmedia_server_runtime.a > /build/link-sha256 && \
    cat /sys/fs/cgroup/memory.peak /sys/fs/cgroup/memory.events > /build/compile-memory && cat /build/compile-memory
FROM system AS native-files
# Install the package owners obtained from the qualified private SDK's ELF closure.
RUN --mount=from=vendor,source=debian,target=/repo,readonly --mount=from=vendor,source=native-runtime-packages,target=/tmp/sdk-packages,readonly \
    test -s /tmp/sdk-packages && \
    printf '%s\n' 'deb [check-valid-until=no by-hash=no signed-by=/usr/share/keyrings/debian-archive-keyring.gpg] file:/repo sid main' > /etc/apt/sources.list && \
    apt-get -o APT::Update::Error-Mode=any -o Acquire::Languages=none update && \
    xargs apt-get -y --no-install-recommends install < /tmp/sdk-packages && \
    rm -f /etc/apt/sources.list && rm -rf /var/lib/apt/lists/*
COPY --from=native-build /opt/mediaserver-sdk/ /opt/mediaserver-sdk/
COPY --from=native-build /src/frontend/THIRD_PARTY_NOTICES.txt /usr/share/doc/mediaserver/frontend/THIRD_PARTY_NOTICES.txt
COPY --from=native-build /build/media_server /usr/local/bin/media_server
COPY --from=native-build /build/media_server.native-sdk /usr/local/bin/media_server.native-sdk
COPY --from=native-build /build/compile-memory /usr/share/doc/mediaserver/compile-memory
COPY --from=native-build /build/link-sha256 /usr/share/doc/mediaserver/link-sha256
ENV MEDIA_SERVER_NATIVE_MEMORY_PREFIX=/opt/mediaserver-sdk \
    PATH=/opt/mediaserver-sdk/bin:$PATH \
    GST_PLUGIN_SYSTEM_PATH_1_0=/opt/mediaserver-sdk/lib/gstreamer-1.0
RUN echo /opt/mediaserver-sdk/lib > /etc/ld.so.conf.d/00-mediaserver-sdk.conf

# Check the copied runtime bytes using the original build tool without shipping CMake.
FROM native-configured AS native-readback
COPY packaging/native-memory/binary-binding.cmake packaging/native-memory/selected-scanner.cmake packaging/native-memory/pkgconfig_path.py /verify/
RUN --mount=from=native-files,source=/opt/mediaserver-sdk,target=/opt/mediaserver-sdk,readonly \
    --mount=from=native-files,source=/usr/local/bin,target=/verify/bin,readonly \
    cmake -DMODE=check -DBINARY=/verify/bin/media_server -DSDK_PREFIX=/opt/mediaserver-sdk \
      -P /verify/binary-binding.cmake && cp /verify/bin/media_server.native-sdk /verified-native-sdk

FROM native-files AS runtime-native
ENV GI_TYPELIB_PATH=/opt/mediaserver-sdk/lib/mediaserver-girepository
COPY --from=native-readback /verified-native-sdk /usr/share/doc/mediaserver/native-sdk-readback

FROM runtime-${MEDIA_SDK_PROFILE} AS final
ARG PRODUCT_SOURCE_SHA
ARG NATIVE_SDK_SHA256
LABEL io.mediaserver.product.source.sha256="$PRODUCT_SOURCE_SHA" io.mediaserver.linux-sdk.sha256="$NATIVE_SDK_SHA256"
COPY LICENSE NOTICE THIRD_PARTY_NOTICES.md /usr/share/doc/mediaserver/
COPY docs/assets/ /opt/mediaserver/docs/assets/
COPY packaging/linux/check-image.sh /tmp/check-image.sh
RUN ldconfig && sh /tmp/check-image.sh && rm /tmp/check-image.sh && \
    groupadd -g 10001 mediaserver && useradd -u 10001 -g 10001 -M -d /var/lib/mediaserver -s /usr/sbin/nologin mediaserver && \
    install -d -o 10001 -g 10001 -m 0700 /var/lib/mediaserver /var/lib/mediaserver/recordings /var/tmp/mediaserver && \
    mkdir -p /opt/mediaserver/models /opt/mediaserver/video
WORKDIR /opt/mediaserver
ENV HOME=/var/lib/mediaserver TMPDIR=/var/tmp/mediaserver XDG_CACHE_HOME=/var/tmp/mediaserver/cache \
    MEDIA_SERVER_RECORDING_STORAGE_ROOT=/var/lib/mediaserver/recordings \
    MEDIA_SERVER_SOURCE_REGISTRY=/var/lib/mediaserver/sources.json MEDIA_SERVER_PUBLISHED_VIEWS=/var/lib/mediaserver/views.json \
    MEDIA_SERVER_ANALYSIS_REGISTRY=/var/lib/mediaserver/analysis.json MEDIA_SERVER_AUTH_USERS_FILE=/var/lib/mediaserver/users.json \
    MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_PATH=/var/lib/mediaserver/va_events.jsonl \
    MEDIA_SERVER_ANALYSIS_EVENT_SNAPSHOT_DIR=/var/lib/mediaserver/va_snapshots MEDIA_SERVER_ANALYSIS_EVENT_CLIP_DIR=/var/lib/mediaserver/va_clips \
    MEDIA_SERVER_VISUAL_SEARCH_MODEL_DIRECTORY=/opt/mediaserver/models/v430-siglip2
USER 10001:10001
EXPOSE 8554/tcp 8080/tcp
STOPSIGNAL SIGTERM
ENTRYPOINT ["/usr/local/bin/media_server"]
