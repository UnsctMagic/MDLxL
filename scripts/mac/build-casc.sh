#!/bin/bash
# Builds the macOS game-file reader electron/casc/CascBridge-0.9.0-mac from
# electron/CascBridge-mac.cpp and CascLib 1.50 (the version of the Windows CascLib.dll),
# fetched at its pinned commit. Run on a Mac; it builds for that Mac's own chip.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
work="${MDLXL_MAC_WORK:-$root/out/mac-build}"
commit=a1197edf0b3bd4d52c3f39be7fa7b44bb0b98012
mkdir -p "$work"
if [ ! -d "$work/CascLib/.git" ]; then git init -q "$work/CascLib"; git -C "$work/CascLib" remote add origin https://github.com/ladislav-zezula/CascLib.git; fi
git -C "$work/CascLib" fetch -q --depth 1 origin "$commit"
git -C "$work/CascLib" checkout -q --detach FETCH_HEAD
test "$(git -C "$work/CascLib" rev-parse HEAD)" = "$commit"

src="$work/CascLib/src" objects="$work/casc-objects"
rm -rf "$objects"; mkdir -p "$objects"
# CascLib 1.50 predates the strict headers of current Apple compilers; include what it uses.
flags=(-O2 -mmacosx-version-min=12.0 -D_7ZIP_ST -DBZ_STRICT_ANSI -w -include stdio.h -include stdarg.h -include wchar.h -include string.h)
for file in common/Common.cpp common/Directory.cpp common/Csv.cpp common/FileStream.cpp common/FileTree.cpp common/ListFile.cpp common/RootHandler.cpp \
  CascCommon.cpp CascDecompress.cpp CascDecrypt.cpp CascDumpData.cpp CascFiles.cpp CascFindFile.cpp CascIndexFiles.cpp CascOpenFile.cpp CascOpenStorage.cpp \
  CascReadFile.cpp CascRootFile_Diablo3.cpp CascRootFile_Install.cpp CascRootFile_MNDX.cpp CascRootFile_Text.cpp CascRootFile_TVFS.cpp CascRootFile_OW.cpp \
  CascRootFile_WoW.cpp md5/md5.cpp; do
  clang++ -std=c++17 "${flags[@]}" -c "$src/$file" -o "$objects/$(echo "$file" | tr / _).o"
done
clang "${flags[@]}" -c "$src/jenkins/lookup3.c" -o "$objects/lookup3.o"
clang++ -std=c++17 "${flags[@]}" -I "$src" "$root/electron/CascBridge-mac.cpp" "$objects"/*.o -lz -lbz2 -o "$root/electron/casc/CascBridge-0.9.0-mac"
codesign --force --sign - "$root/electron/casc/CascBridge-0.9.0-mac"
# A missing storage must answer with a readable error line, never crash.
answer="$("$root/electron/casc/CascBridge-0.9.0-mac" /nonexistent < /dev/null || true)"
case "$answer" in '!'*) echo "CascBridge built: $(file -b "$root/electron/casc/CascBridge-0.9.0-mac")";; *) echo "Unexpected reader answer: $answer"; exit 1;; esac
