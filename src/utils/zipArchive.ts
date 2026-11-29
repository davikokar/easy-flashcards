/* eslint-disable no-bitwise -- zip headers, UTF-8 and base64 are defined on bits and bytes. */
// Generic zip reading and writing, with no deck rules in it (those are deckPackage.ts's).
// Pure on purpose: no react, no react-native, and no Buffer, TextEncoder or TextDecoder, so it
// runs under Hermes, Jest and a Cloudflare Worker alike. It is the only file in src/ that imports
// fflate.
import { Inflate, zipSync } from 'fflate';
import type { Zippable } from 'fflate';

export type ZipErrorCode = 'corrupt' | 'encrypted' | 'tooLarge';

/** `message` is English, for diagnostics; callers map `code` to their own error code. */
export class ZipError extends Error {
  readonly code: ZipErrorCode;

  constructor(code: ZipErrorCode, message: string) {
    super(message);
    this.name = 'ZipError';
    this.code = code;
  }
}

/** One entry of the central directory, as the archive declares it. Nothing was inflated. */
export interface ZipEntry {
  /** As written; a directory ends with `/`. Never normalised, so callers can judge it. */
  name: string;
  /** The uncompressed size the archive declares; `inflateZipEntries` proves it. */
  size: number;
  compressedSize: number;
  /** 0 is stored and 8 is deflate; anything else cannot be inflated. */
  compression: number;
  /** Encrypted entries cannot be read. */
  encrypted: boolean;
  isDirectory: boolean;
  /** Where the entry's local header starts; only `inflateZipEntries` reads it. */
  localHeaderOffset: number;
}

export interface ZipLimits {
  maxEntryBytes: number;
  maxTotalBytes: number;
}

export interface ZipFile {
  path: string;
  bytes: Uint8Array;
}

const LOCAL_HEADER_SIGNATURE = 0x04034b50;
const CENTRAL_HEADER_SIGNATURE = 0x02014b50;
const END_RECORD_SIGNATURE = 0x06054b50;
const LOCAL_HEADER_SIZE = 30;
const CENTRAL_HEADER_SIZE = 46;
const END_RECORD_SIZE = 22;
const MAX_COMMENT_SIZE = 0xffff;
const ENCRYPTED_FLAGS = 0x1 | 0x40;
const UTF8_NAME_FLAG = 0x800;
const STORED = 0;
const DEFLATED = 8;
// Bounds how much one push of compressed bytes can inflate to (about 1032 times) before the size
// check sees it.
const INFLATE_SLICE_BYTES = 8192;
const CHARS_PER_CALL = 8192;

function readU16(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readU32(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function charsToString(codeUnits: number[]): string {
  let text = '';
  for (let start = 0; start < codeUnits.length; start += CHARS_PER_CALL) {
    text += String.fromCharCode.apply(
      null,
      codeUnits.slice(start, start + CHARS_PER_CALL),
    );
  }
  return text;
}

// ---------------------------------------------------------------------------------------------
// UTF-8

/** UTF-8 bytes of `text`. A lone surrogate becomes U+FFFD. No byte order mark is written. */
export function utf8Encode(text: string): Uint8Array {
  const codePoints: number[] = [];
  let length = 0;
  for (let i = 0; i < text.length; i++) {
    let code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i++;
      }
    }
    if (code >= 0xd800 && code <= 0xdfff) {
      code = 0xfffd;
    }
    codePoints.push(code);
    length += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }

  const bytes = new Uint8Array(length);
  let o = 0;
  for (const code of codePoints) {
    if (code < 0x80) {
      bytes[o++] = code;
    } else if (code < 0x800) {
      bytes[o++] = 0xc0 | (code >> 6);
      bytes[o++] = 0x80 | (code & 0x3f);
    } else if (code < 0x10000) {
      bytes[o++] = 0xe0 | (code >> 12);
      bytes[o++] = 0x80 | ((code >> 6) & 0x3f);
      bytes[o++] = 0x80 | (code & 0x3f);
    } else {
      bytes[o++] = 0xf0 | (code >> 18);
      bytes[o++] = 0x80 | ((code >> 12) & 0x3f);
      bytes[o++] = 0x80 | ((code >> 6) & 0x3f);
      bytes[o++] = 0x80 | (code & 0x3f);
    }
  }
  return bytes;
}

// The WHATWG decoder: the same text as TextDecoder, an ill-formed sequence being one U+FFFD.
// Returns null on the first ill-formed sequence when `fatal`.
function decodeUtf8(bytes: Uint8Array, fatal: boolean): string | null {
  const units: number[] = [];
  let text = '';
  let codePoint = 0;
  let needed = 0;
  let seen = 0;
  let lower = 0x80;
  let upper = 0xbf;

  const emit = (code: number) => {
    if (code > 0xffff) {
      const offset = code - 0x10000;
      units.push(0xd800 + (offset >> 10), 0xdc00 + (offset & 0x3ff));
    } else {
      units.push(code);
    }
    if (units.length >= CHARS_PER_CALL) {
      text += charsToString(units);
      units.length = 0;
    }
  };

  let i = 0;
  while (i < bytes.length) {
    const byte = bytes[i];
    let ill = false;
    if (needed === 0) {
      i++;
      if (byte <= 0x7f) {
        emit(byte);
      } else if (byte >= 0xc2 && byte <= 0xdf) {
        needed = 1;
        codePoint = byte & 0x1f;
      } else if (byte >= 0xe0 && byte <= 0xef) {
        if (byte === 0xe0) {
          lower = 0xa0;
        }
        if (byte === 0xed) {
          upper = 0x9f;
        }
        needed = 2;
        codePoint = byte & 0xf;
      } else if (byte >= 0xf0 && byte <= 0xf4) {
        if (byte === 0xf0) {
          lower = 0x90;
        }
        if (byte === 0xf4) {
          upper = 0x8f;
        }
        needed = 3;
        codePoint = byte & 0x7;
      } else {
        ill = true;
      }
    } else if (byte < lower || byte > upper) {
      // The byte is read again as the start of what follows.
      needed = 0;
      seen = 0;
      codePoint = 0;
      lower = 0x80;
      upper = 0xbf;
      ill = true;
    } else {
      i++;
      lower = 0x80;
      upper = 0xbf;
      codePoint = (codePoint << 6) | (byte & 0x3f);
      seen++;
      if (seen === needed) {
        emit(codePoint);
        needed = 0;
        seen = 0;
        codePoint = 0;
      }
    }
    if (ill) {
      if (fatal) {
        return null;
      }
      emit(0xfffd);
    }
  }
  if (needed !== 0) {
    if (fatal) {
      return null;
    }
    emit(0xfffd);
  }
  return text + charsToString(units);
}

/**
 * The text of UTF-8 `bytes`, each ill-formed sequence being U+FFFD. A byte order mark is kept as
 * U+FEFF; the caller that expects one strips it.
 */
export function utf8Decode(bytes: Uint8Array): string {
  return decodeUtf8(bytes, false) as string;
}

// ---------------------------------------------------------------------------------------------
// Base64

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_PAD = 0x3d;
const NOT_BASE64 = 255;
const BASE64_CODES = new Uint8Array(64);
const BASE64_VALUES = new Uint8Array(256).fill(NOT_BASE64);
for (let i = 0; i < 64; i++) {
  BASE64_CODES[i] = BASE64_ALPHABET.charCodeAt(i);
  BASE64_VALUES[BASE64_ALPHABET.charCodeAt(i)] = i;
}

/** Standard base64 with `=` padding and no line breaks. */
export function bytesToBase64(bytes: Uint8Array): string {
  const chars = new Uint8Array(Math.ceil(bytes.length / 3) * 4);
  let o = 0;
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const triple = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    chars[o++] = BASE64_CODES[triple >> 18];
    chars[o++] = BASE64_CODES[(triple >> 12) & 63];
    chars[o++] = BASE64_CODES[(triple >> 6) & 63];
    chars[o++] = BASE64_CODES[triple & 63];
  }
  const left = bytes.length - i;
  if (left === 1) {
    chars[o++] = BASE64_CODES[bytes[i] >> 2];
    chars[o++] = BASE64_CODES[(bytes[i] << 4) & 63];
    chars[o++] = BASE64_PAD;
    chars[o++] = BASE64_PAD;
  } else if (left === 2) {
    const pair = (bytes[i] << 8) | bytes[i + 1];
    chars[o++] = BASE64_CODES[pair >> 10];
    chars[o++] = BASE64_CODES[(pair >> 4) & 63];
    chars[o++] = BASE64_CODES[(pair << 2) & 63];
    chars[o++] = BASE64_PAD;
  }

  let text = '';
  for (let start = 0; start < chars.length; start += CHARS_PER_CALL) {
    text += String.fromCharCode.apply(
      null,
      chars.subarray(start, start + CHARS_PER_CALL) as unknown as number[],
    );
  }
  return text;
}

/**
 * Bytes of standard base64. ASCII whitespace is ignored, as in the line-wrapped content GitHub
 * returns, and padding is optional. Throws an `Error` on any other character.
 */
export function base64ToBytes(text: string): Uint8Array {
  const bytes = new Uint8Array(Math.floor((text.length * 3) / 4));
  let o = 0;
  let buffer = 0;
  let bits = 0;
  let digits = 0;
  let padding = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 0x20 || (code >= 0x09 && code <= 0x0d)) {
      continue;
    }
    if (code === BASE64_PAD) {
      padding++;
      continue;
    }
    const value = code < 256 ? BASE64_VALUES[code] : NOT_BASE64;
    if (value === NOT_BASE64 || padding > 0) {
      throw new Error('Invalid base64 text.');
    }
    digits++;
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[o++] = (buffer >> bits) & 0xff;
      buffer &= (1 << bits) - 1;
    }
  }
  if (digits % 4 === 1 || padding > 2 || (padding > 0 && (digits + padding) % 4 !== 0)) {
    throw new Error('Invalid base64 text.');
  }
  return o === bytes.length ? bytes : bytes.slice(0, o);
}

// ---------------------------------------------------------------------------------------------
// Reading

/** True when `bytes` starts a zip: a local file header, or the end record of an empty archive. */
export function hasZipSignature(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06))
  );
}

function corrupt(message: string): ZipError {
  return new ZipError('corrupt', message);
}

function findEndRecord(bytes: Uint8Array): number {
  const lowest = Math.max(0, bytes.length - END_RECORD_SIZE - MAX_COMMENT_SIZE);
  for (let at = bytes.length - END_RECORD_SIZE; at >= lowest; at--) {
    if (
      readU32(bytes, at) === END_RECORD_SIGNATURE &&
      at + END_RECORD_SIZE + readU16(bytes, at + 20) <= bytes.length
    ) {
      return at;
    }
  }
  throw corrupt('This is not a readable zip file: its end record is missing.');
}

function decodeEntryName(raw: Uint8Array, flags: number): string {
  const text = decodeUtf8(raw, true);
  if (text !== null) {
    return text;
  }
  // Without the UTF-8 flag, the old convention is a single-byte code page; Latin-1 is its nearest.
  if ((flags & UTF8_NAME_FLAG) === 0) {
    return charsToString(Array.from(raw));
  }
  return utf8Decode(raw);
}

/**
 * Lists the entries from the central directory without inflating anything, so the caller can
 * apply its limits and path rules first. Throws `ZipError` `corrupt` when the archive cannot be
 * read, which includes zip64 archives and ones that span disks.
 */
export function listZipEntries(bytes: Uint8Array): ZipEntry[] {
  const end = findEndRecord(bytes);
  const count = readU16(bytes, end + 10);
  const directorySize = readU32(bytes, end + 12);
  const directoryOffset = readU32(bytes, end + 16);
  if (
    readU16(bytes, end + 4) !== 0 ||
    readU16(bytes, end + 6) !== 0 ||
    readU16(bytes, end + 8) !== count
  ) {
    throw corrupt('Zip files that span several disks are not supported.');
  }
  if (count === 0xffff || directorySize === 0xffffffff || directoryOffset === 0xffffffff) {
    throw corrupt('Zip64 archives are not supported.');
  }
  const directoryEnd = directoryOffset + directorySize;
  if (directoryEnd > end) {
    throw corrupt('The zip file is truncated: its central directory is out of range.');
  }

  const entries: ZipEntry[] = [];
  let at = directoryOffset;
  for (let i = 0; i < count; i++) {
    if (at + CENTRAL_HEADER_SIZE > directoryEnd || readU32(bytes, at) !== CENTRAL_HEADER_SIGNATURE) {
      throw corrupt('The zip file is corrupt: a central directory entry is unreadable.');
    }
    const flags = readU16(bytes, at + 8);
    const compression = readU16(bytes, at + 10);
    const compressedSize = readU32(bytes, at + 20);
    const size = readU32(bytes, at + 24);
    const nameLength = readU16(bytes, at + 28);
    const extraLength = readU16(bytes, at + 30);
    const commentLength = readU16(bytes, at + 32);
    const localHeaderOffset = readU32(bytes, at + 42);
    const next = at + CENTRAL_HEADER_SIZE + nameLength + extraLength + commentLength;
    if (next > directoryEnd) {
      throw corrupt('The zip file is corrupt: a central directory entry is cut short.');
    }
    if (compressedSize === 0xffffffff || size === 0xffffffff || localHeaderOffset === 0xffffffff) {
      throw corrupt('Zip64 archives are not supported.');
    }
    if (localHeaderOffset >= directoryOffset) {
      throw corrupt('The zip file is corrupt: an entry starts outside the file data.');
    }
    const nameStart = at + CENTRAL_HEADER_SIZE;
    const name = decodeEntryName(bytes.subarray(nameStart, nameStart + nameLength), flags);
    entries.push({
      name,
      size,
      compressedSize,
      compression,
      encrypted: (flags & ENCRYPTED_FLAGS) !== 0,
      isDirectory: name.endsWith('/'),
      localHeaderOffset,
    });
    at = next;
  }
  return entries;
}

function compressedBytesOf(bytes: Uint8Array, entry: ZipEntry): Uint8Array {
  const header = entry.localHeaderOffset;
  if (header + LOCAL_HEADER_SIZE > bytes.length || readU32(bytes, header) !== LOCAL_HEADER_SIGNATURE) {
    throw corrupt(`The zip file is corrupt: "${entry.name}" has no readable local header.`);
  }
  const start = header + LOCAL_HEADER_SIZE + readU16(bytes, header + 26) + readU16(bytes, header + 28);
  const end = start + entry.compressedSize;
  if (end > bytes.length) {
    throw corrupt(`The zip file is truncated: the data of "${entry.name}" is cut short.`);
  }
  return bytes.subarray(start, end);
}

function sizeMismatch(entry: ZipEntry): ZipError {
  return corrupt(`"${entry.name}" does not inflate to the ${entry.size} bytes it declares.`);
}

function inflateEntry(bytes: Uint8Array, entry: ZipEntry): Uint8Array {
  const data = compressedBytesOf(bytes, entry);
  if (entry.compression === STORED) {
    if (data.length !== entry.size) {
      throw sizeMismatch(entry);
    }
    return data.slice();
  }

  // Inflated in slices into a buffer of the declared size, so a stream that outgrows it is
  // stopped after one slice rather than inflated to the end.
  const out = new Uint8Array(entry.size);
  let written = 0;
  const stream = new Inflate(chunk => {
    if (written + chunk.length > entry.size) {
      throw sizeMismatch(entry);
    }
    out.set(chunk, written);
    written += chunk.length;
  });
  try {
    let start = 0;
    do {
      const sliceEnd = Math.min(start + INFLATE_SLICE_BYTES, data.length);
      stream.push(data.subarray(start, sliceEnd), sliceEnd === data.length);
      start = sliceEnd;
    } while (start < data.length);
  } catch (error) {
    if (error instanceof ZipError) {
      throw error;
    }
    throw corrupt(`The data of "${entry.name}" is not valid deflate data.`);
  }
  if (written !== entry.size) {
    throw sizeMismatch(entry);
  }
  return out;
}

/**
 * Inflates exactly `entries` (from `listZipEntries(bytes)`), in that order. Refuses an encrypted
 * entry, a method other than stored or deflate, and any declared size over `limits` before
 * inflating anything; an entry whose real size is not its declared size is `corrupt`. Memory is
 * bounded by `limits.maxTotalBytes`. CRC checksums are not verified.
 */
export function inflateZipEntries(
  bytes: Uint8Array,
  entries: readonly ZipEntry[],
  limits: ZipLimits,
): Uint8Array[] {
  let total = 0;
  for (const entry of entries) {
    if (entry.encrypted) {
      throw new ZipError('encrypted', `"${entry.name}" is encrypted.`);
    }
    if (entry.compression !== STORED && entry.compression !== DEFLATED) {
      throw corrupt(`"${entry.name}" uses compression method ${entry.compression}.`);
    }
    if (entry.size > limits.maxEntryBytes) {
      throw new ZipError(
        'tooLarge',
        `"${entry.name}" declares ${entry.size} bytes, over the limit of ${limits.maxEntryBytes}.`,
      );
    }
    total += entry.size;
    if (total > limits.maxTotalBytes) {
      throw new ZipError(
        'tooLarge',
        `The entries together declare more than the limit of ${limits.maxTotalBytes} bytes.`,
      );
    }
  }
  return entries.map(entry => inflateEntry(bytes, entry));
}

// ---------------------------------------------------------------------------------------------
// Writing

// Already compressed; deflating them again costs time and gains nothing.
const ALREADY_COMPRESSED = /\.(png|jpe?g)$/i;
// Fixed, so the same files always make the same archive. The earliest date a zip can hold.
const FIXED_MODIFIED = new Date(1980, 0, 1);

/**
 * A zip of `files`: PNG and JPEG stored, everything else deflated. Throws an `Error` for an empty
 * or repeated path.
 */
export function writeZip(files: readonly ZipFile[]): Uint8Array {
  const zippable: Zippable = Object.create(null);
  for (const file of files) {
    if (file.path === '' || file.path in zippable) {
      throw new Error(`Cannot write a zip with the path "${file.path}".`);
    }
    zippable[file.path] = [
      file.bytes,
      { level: ALREADY_COMPRESSED.test(file.path) ? 0 : 6, mtime: FIXED_MODIFIED },
    ];
  }
  return zipSync(zippable);
}
