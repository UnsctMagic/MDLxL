// macOS build of the local-only Warcraft III CASC reader. Same line protocol as
// CascBridge.cs (the Windows helper): base64 path lines in; READY, base64 bytes,
// -, or !base64 error out. It opens local storage only and never goes online.
// Built against CascLib 1.50 (static) by .github/workflows/mac.yml.
#include "CascLib.h"
#include <cctype>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <stdexcept>
#include <string>
#include <vector>

static const char B64[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

static std::string encode(const unsigned char *data, size_t size) {
  std::string out; out.reserve((size + 2) / 3 * 4);
  for (size_t i = 0; i < size; i += 3) {
    unsigned value = data[i] << 16 | (i + 1 < size ? data[i + 1] << 8 : 0) | (i + 2 < size ? data[i + 2] : 0);
    out += B64[value >> 18 & 63]; out += B64[value >> 12 & 63];
    out += i + 1 < size ? B64[value >> 6 & 63] : '='; out += i + 2 < size ? B64[value & 63] : '=';
  }
  return out;
}
static std::string encode(const std::string &text) { return encode(reinterpret_cast<const unsigned char *>(text.data()), text.size()); }

static std::string decode(const std::string &text) {
  std::string out; unsigned value = 0; int bits = -8;
  for (char c : text) {
    const char *at = std::strchr(B64, c);
    if (c == '=' || c == '\r' || c == '\n') continue;
    if (!c || !at) throw std::runtime_error("Invalid request.");
    value = value << 6 | unsigned(at - B64); bits += 6;
    if (bits >= 0) { out += char(value >> bits & 255); bits -= 8; }
  }
  return out;
}

static void line(const std::string &text) { std::fwrite(text.data(), 1, text.size(), stdout); std::fputc('\n', stdout); std::fflush(stdout); }
static void fail(const std::string &message) { line("!" + encode(message)); }
static std::string lower(std::string text) { for (char &c : text) c = char(std::tolower((unsigned char)c)); return text; }
static std::string extension(const std::string &name) {
  size_t dot = name.find_last_of('.'), slash = name.find_last_of("\\/:");
  return dot == std::string::npos || (slash != std::string::npos && dot < slash) ? "" : lower(name.substr(dot));
}
static std::string hex(const BYTE *key) { static const char D[] = "0123456789ABCDEF"; std::string out; for (int i = 0; i < 16; i++) { out += D[key[i] >> 4]; out += D[key[i] & 15]; } return out; }

static std::string assetNames(HANDLE storage, const std::string &kind) {
  CASC_FIND_DATA data; std::memset(&data, 0, sizeof data);
  HANDLE find = CascFindFirstFile(storage, "*", &data, nullptr);
  if (find == nullptr || find == INVALID_HANDLE_VALUE) throw std::runtime_error("Cannot list Warcraft CASC files.");
  std::string names; int count = 0;
  try {
    do {
      std::string name = data.szFileName, ext = extension(name);
      if (kind == "@files") {
        if (name.empty()) continue;
        if (++count > 1000000) throw std::runtime_error("Game file listing exceeds its file limit.");
        names += name + "\t" + hex(data.CKey) + "\t" + std::to_string((unsigned long long)data.FileSize) + "\n";
      } else if (kind == "@sounds" ? (ext == ".wav" || ext == ".mp3" || ext == ".ogg" || ext == ".flac")
               : kind == "@models" ? (ext == ".mdx" || ext == ".mdl")
               : (ext == ".blp" || ext == ".dds" || ext == ".tga" || ext == ".png" || ext == ".jpg" || ext == ".jpeg" || ext == ".webp")) {
        if (++count > 300000) throw std::runtime_error("Texture library exceeds its file limit.");
        names += name + "\t" + hex(data.CKey) + "\n";
      }
    } while (CascFindNextFile(find, &data));
  } catch (...) { CascFindClose(find); throw; }
  CascFindClose(find);
  return names;
}

// Reads one opened file. Returns false for an empty file; throws on a damaged read.
static bool readOpened(HANDLE file, std::vector<unsigned char> &bytes, const char *what) {
  ULONGLONG size = 0; DWORD read = 0;
  if (!CascGetFileSize64(file, &size)) throw std::runtime_error(std::string("Cannot read CASC size: ") + std::to_string(GetCascError()));
  if (size == 0) return false;
  if (size > 64ull * 1024 * 1024) throw std::runtime_error(std::string(what) + " exceeds 64 MiB.");
  bytes.resize(size_t(size));
  if (!CascReadFile(file, bytes.data(), DWORD(size), &read) || read != DWORD(size)) throw std::runtime_error(std::string("Incomplete CASC ") + what + " (" + std::to_string(GetCascError()) + ").");
  return true;
}

static void readKey(HANDLE storage, const std::string &text) {
  if (text.size() != 32) throw std::runtime_error("Invalid game file content key.");
  BYTE key[16];
  for (int i = 0; i < 16; i++) { char pair[3] = { text[i * 2], text[i * 2 + 1], 0 }; char *end; key[i] = BYTE(std::strtoul(pair, &end, 16)); if (*end) throw std::runtime_error("Invalid game file content key."); }
  HANDLE file; if (!CascOpenFile(storage, key, 0xffffffff, 0x11, &file)) { line("-"); return; }
  std::vector<unsigned char> bytes; bool found;
  try { found = readOpened(file, bytes, "game file"); } catch (...) { CascCloseFile(file); throw; }
  CascCloseFile(file);
  line(found ? encode(bytes.data(), bytes.size()) : "-");
}

static void readName(HANDLE storage, std::string name) {
  for (char &c : name) if (c == '/') c = '\\';
  size_t dot = name.find_last_of('.'), slash = name.find_last_of('\\');
  std::string dds = (dot == std::string::npos || (slash != std::string::npos && dot < slash) ? name : name.substr(0, dot)) + ".dds";
  std::vector<std::string> candidates = name.find(':') != std::string::npos ? std::vector<std::string>{ name, dds } : std::vector<std::string>{ "war3.w3mod:" + name, "war3.w3mod:" + dds, name, dds };
  for (const std::string &candidate : candidates) {
    HANDLE file; if (!CascOpenFile(storage, candidate.c_str(), 0xffffffff, 0x10, &file)) continue;
    std::vector<unsigned char> bytes; bool found;
    try { found = readOpened(file, bytes, "texture"); } catch (...) { CascCloseFile(file); throw; }
    CascCloseFile(file);
    if (found) { line(encode(bytes.data(), bytes.size())); return; }
  }
  line("-");
}

int main(int argc, char **argv) {
  HANDLE storage = nullptr;
  if (argc < 2 || !CascOpenStorage(argv[1], 0xffffffff, &storage)) { fail("Cannot open Warcraft CASC storage (" + std::to_string(GetCascError()) + ")."); return 1; }
  line("READY");
  char *buffer = nullptr; size_t capacity = 0; ssize_t length;
  while ((length = getline(&buffer, &capacity, stdin)) >= 0) {
    try {
      std::string name = decode(std::string(buffer, size_t(length)));
      if (name == "@textures" || name == "@models" || name == "@sounds" || name == "@files") line(encode(assetNames(storage, name)));
      else if (name.rfind("@ckey:", 0) == 0) readKey(storage, name.substr(6));
      else readName(storage, name);
    } catch (const std::exception &error) { fail(error.what()); }
  }
  std::free(buffer);
  CascCloseStorage(storage);
  return 0;
}
