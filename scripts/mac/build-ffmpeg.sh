#!/bin/bash
# Builds the macOS FFmpeg for GIF recording: the same FFmpeg 8.1.2 release and LGPL-only
# licence flags as the Windows build (electron/ffmpeg/SOURCE.txt), from the hash-checked
# source tarball, with no external libraries. Run on a Mac; it builds for that Mac's own chip.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
work="${MDLXL_MAC_WORK:-$root/out/mac-build}"
version=8.1.2
sha=464beb5e7bf0c311e68b45ae2f04e9cc2af88851abb4082231742a74d97b524c
target="$root/electron/ffmpeg"
mkdir -p "$work"
tarball="$work/ffmpeg-$version.tar.xz"
[ -f "$tarball" ] || curl -fsSL "https://ffmpeg.org/releases/ffmpeg-$version.tar.xz" -o "$tarball"
echo "$sha  $tarball" | shasum -a 256 -c -
if [ ! -x "$work/ffmpeg-bin/ffmpeg" ]; then
  rm -rf "$work/ffmpeg-$version"; tar -xf "$tarball" -C "$work"
  cd "$work/ffmpeg-$version"
  # Intel Macs have no nasm by default; GIF encoding does not need the hand-written assembly.
  asm=(); [ "$(uname -m)" = x86_64 ] && ! command -v nasm > /dev/null && asm=(--disable-x86asm)
  ./configure ${asm[@]+"${asm[@]}"} --prefix="$work/ffmpeg-install" --disable-gpl --disable-nonfree --disable-version3 --disable-autodetect \
    --enable-static --disable-shared --disable-programs --enable-ffmpeg --disable-doc --disable-debug --disable-network \
    --extra-cflags=-mmacosx-version-min=12.0 --extra-ldflags=-mmacosx-version-min=12.0
  make -j"$(sysctl -n hw.ncpu)"
  mkdir -p "$work/ffmpeg-bin"; cp ffmpeg "$work/ffmpeg-bin/ffmpeg"
  cp COPYING.LGPLv2.1 "$work/ffmpeg-bin/COPYING.LGPLv2.1"
fi
cp "$work/ffmpeg-bin/ffmpeg" "$target/ffmpeg"
cmp -s "$work/ffmpeg-bin/COPYING.LGPLv2.1" "$target/COPYING.LGPLv2.1" || { echo "FFmpeg licence text differs from the tracked copy."; exit 1; }
codesign --force --sign - "$target/ffmpeg"
cat > "$target/SOURCE-macos.txt" <<TEXT
FFmpeg $version for macOS ($(uname -m))
Source tarball: https://ffmpeg.org/releases/ffmpeg-$version.tar.xz
SHA256:         $sha
Built by:       scripts/mac/build-ffmpeg.sh (no external libraries)
Configuration:  $("$target/ffmpeg" -hide_banner -version | grep '^configuration:' | cut -d' ' -f2-)

This binary is LGPL-2.1-only (see COPYING.LGPLv2.1). The complete corresponding
source is the tarball above, matching the SHA256.
TEXT
otool -L "$target/ffmpeg"
