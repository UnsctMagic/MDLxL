#!/bin/bash
# Builds the macOS game-file reader electron/casc/CascBridge-0.9.0-mac from
# electron/CascBridge-mac.cpp and CascLib 2.1 (the release whose file listing layout the
# Windows CascLib.dll uses: FileSize after CKey, EKey and tag mask), fetched at its pinned
# commit. Run on a Mac; it builds for that Mac's own chip.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
work="${MDLXL_MAC_WORK:-$root/out/mac-build}"
commit=684f956232c703f8b7010b162bdeeea8f88d35f8
mkdir -p "$work"
if [ ! -d "$work/CascLib/.git" ]; then git init -q "$work/CascLib"; git -C "$work/CascLib" remote add origin https://github.com/ladislav-zezula/CascLib.git; fi
git -C "$work/CascLib" fetch -q --depth 1 origin "$commit"
git -C "$work/CascLib" checkout -q --detach FETCH_HEAD
test "$(git -C "$work/CascLib" rev-parse HEAD)" = "$commit"

lib="$work/CascLib" objects="$work/casc-objects"
rm -rf "$objects"; mkdir -p "$objects"
# The library's own source list (its CMake SRC_FILES); the Mac uses the system zlib and bzip2.
sources=$(tr -d '\r' < "$lib/CMakeLists.txt" | awk '/^set\(SRC_FILES/{on=1;next} on&&/\)/{exit} on&&NF{print $1}')
count=$(echo "$sources" | grep -cE '\.(c|cpp)$' || true)
[ "$count" -ge 20 ] || { echo "CascLib source list not found ($count files)."; exit 1; }
case "$sources" in *md5*) ;; *) sources="$sources src/md5/md5.cpp";; esac
# Older CascLib predates the strict headers of current Apple compilers; include what it uses.
flags=(-O2 -mmacosx-version-min=12.0 -D_7ZIP_ST -DBZ_STRICT_ANSI -w -include stdio.h -include stdarg.h -include wchar.h -include string.h)
for file in $sources; do
  name="$(echo "$file" | tr / _).o"
  case "$file" in
    *.c) clang "${flags[@]}" -c "$lib/$file" -o "$objects/$name" ;;
    *.cpp) clang++ -std=c++17 "${flags[@]}" -c "$lib/$file" -o "$objects/$name" ;;
  esac
done
clang++ -std=c++17 "${flags[@]}" -I "$lib/src" "$root/electron/CascBridge-mac.cpp" "$objects"/*.o -lz -lbz2 -o "$root/electron/casc/CascBridge-0.9.0-mac"
codesign --force --sign - "$root/electron/casc/CascBridge-0.9.0-mac"
# A missing storage must answer with a readable error line, never crash.
answer="$("$root/electron/casc/CascBridge-0.9.0-mac" /nonexistent < /dev/null || true)"
case "$answer" in '!'*) echo "CascBridge built: $(file -b "$root/electron/casc/CascBridge-0.9.0-mac")";; *) echo "Unexpected reader answer: $answer"; exit 1;; esac
