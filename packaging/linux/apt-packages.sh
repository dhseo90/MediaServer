#!/bin/sh
# 파일 용도: 서명이 유효한 고정 시점 저장소에서 빌드용/실행용 패키지를 같은 규칙으로 해결한다.
set -eu
kind=$1
mode=$2
case "$kind" in build|runtime) ;; *) exit 2;; esac
case "$mode" in resolve|install) ;; *) exit 2;; esac
rm -f /etc/apt/sources.list.d/debian.sources
printf '%s\n' 'deb [check-valid-until=no by-hash=no signed-by=/usr/share/keyrings/debian-archive-keyring.gpg] file:/repo sid main' > /etc/apt/sources.list
apt-get -o APT::Update::Error-Mode=any -o Acquire::Languages=none update >&2
set -- ca-certificates curl zlib1g libssl3t64 libsqlite3-0 libsodium23 libpangocairo-1.0-0 libsentencepiece0 \
    libgstrtspserver-1.0-0 gstreamer1.0-tools gstreamer1.0-rtsp gstreamer1.0-nice gstreamer1.0-plugins-base \
    gstreamer1.0-plugins-good gstreamer1.0-plugins-bad gstreamer1.0-plugins-ugly gstreamer1.0-libav fonts-dejavu-core passwd
if [ "$kind" = build ]; then
    set -- "$@" g++ cmake ninja-build pkg-config cargo rustc unzip python3 libgstreamer1.0-dev \
        libgstreamer-plugins-base1.0-dev libgstreamer-plugins-bad1.0-dev libgstrtspserver-1.0-dev \
        libpango1.0-dev libsodium-dev libssl-dev libsqlite3-dev libsentencepiece-dev zlib1g-dev
fi
if [ "$mode" = resolve ]; then
    apt-get -yq --print-uris --no-install-recommends install "$@"
else
    DEBIAN_FRONTEND=noninteractive apt-get -yq --no-install-recommends install "$@"
    rm /etc/apt/sources.list
    rm -rf /var/lib/apt/lists/*
fi
