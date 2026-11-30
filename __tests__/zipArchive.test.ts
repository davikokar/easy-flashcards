import {
  ZipError,
  base64ToBytes,
  bytesToBase64,
  hasZipSignature,
  inflateZipEntries,
  listZipEntries,
  utf8Decode,
  utf8Encode,
  writeZip,
} from '../src/utils/zipArchive';
import type { ZipFile } from '../src/utils/zipArchive';

const NO_LIMITS = { maxEntryBytes: 1e9, maxTotalBytes: 1e9 };

function bytesOf(text: string): Uint8Array {
  return new Uint8Array(Buffer.from(text, 'utf8'));
}

function textOf(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('utf8');
}

function file(path: string, text: string): ZipFile {
  return { path, bytes: bytesOf(text) };
}

function view(zip: Uint8Array): DataView {
  return new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
}

// writeZip never writes an archive comment, so the end record is the last 22 bytes.
function endRecordOf(zip: Uint8Array): number {
  return zip.length - 22;
}

function centralHeaderOf(zip: Uint8Array, index: number): number {
  const data = view(zip);
  let at = data.getUint32(endRecordOf(zip) + 16, true);
  for (let i = 0; i < index; i++) {
    at +=
      46 + data.getUint16(at + 28, true) + data.getUint16(at + 30, true) + data.getUint16(at + 32, true);
  }
  return at;
}

function compressedDataOf(zip: Uint8Array, index: number): number {
  const data = view(zip);
  const header = data.getUint32(centralHeaderOf(zip, index) + 42, true);
  return header + 30 + data.getUint16(header + 26, true) + data.getUint16(header + 28, true);
}

function copyOf(zip: Uint8Array): Uint8Array {
  return zip.slice();
}

function withDeclaredSize(zip: Uint8Array, index: number, size: number): Uint8Array {
  const patched = copyOf(zip);
  view(patched).setUint32(centralHeaderOf(zip, index) + 24, size, true);
  return patched;
}

function withCompressedSize(zip: Uint8Array, index: number, size: number): Uint8Array {
  const patched = copyOf(zip);
  view(patched).setUint32(centralHeaderOf(zip, index) + 20, size, true);
  return patched;
}

function inflateAll(zip: Uint8Array, limits = NO_LIMITS): Uint8Array[] {
  return inflateZipEntries(zip, listZipEntries(zip), limits);
}

function codeOf(run: () => unknown): string | undefined {
  try {
    run();
  } catch (error) {
    return error instanceof ZipError ? error.code : `not a ZipError: ${String(error)}`;
  }
  return undefined;
}

const COMPRESSIBLE = 'flashcards '.repeat(200);

describe('writeZip and listZipEntries', () => {
  it('round-trips files, binary data and an empty file', () => {
    const binary = new Uint8Array(300).map((_, i) => (i * 7) % 256);
    const zip = writeZip([
      file('deck.json', '{"title":"Flags"}'),
      { path: 'images/a.png', bytes: binary },
      file('empty.css', ''),
    ]);

    const entries = listZipEntries(zip);
    const contents = inflateAll(zip);

    expect(entries.map(entry => entry.name)).toEqual(['deck.json', 'images/a.png', 'empty.css']);
    expect(textOf(contents[0])).toBe('{"title":"Flags"}');
    expect(Array.from(contents[1])).toEqual(Array.from(binary));
    expect(contents[2].length).toBe(0);
  });

  it('lists a zip written with no files as no entries', () => {
    expect(listZipEntries(writeZip([]))).toEqual([]);
  });

  it('stores png, jpg and jpeg in any letter case and deflates the rest', () => {
    const zip = writeZip([
      file('a.png', COMPRESSIBLE),
      file('b.JPG', COMPRESSIBLE),
      file('c.Jpeg', COMPRESSIBLE),
      file('d.svg', COMPRESSIBLE),
      file('e.json', COMPRESSIBLE),
      file('png', COMPRESSIBLE),
    ]);

    const entries = listZipEntries(zip);

    expect(entries.map(entry => entry.compression)).toEqual([0, 0, 0, 8, 8, 8]);
    expect(entries[0].compressedSize).toBe(COMPRESSIBLE.length);
    expect(entries[3].compressedSize).toBeLessThan(COMPRESSIBLE.length);
  });

  it('writes the same bytes for the same files', () => {
    const files = [file('deck.json', COMPRESSIBLE), file('a.png', 'x')];

    expect(Array.from(writeZip(files))).toEqual(Array.from(writeZip(files)));
  });

  it('refuses an empty path and a repeated path', () => {
    expect(() => writeZip([file('', 'x')])).toThrow();
    expect(() => writeZip([file('a.json', 'x'), file('a.json', 'y')])).toThrow();
  });

  it('keeps path names with unicode and spaces exactly', () => {
    const paths = ['images/日本語/é-🙂.svg', 'my images/flag (1).png', 'Ünïcode.json'];
    const zip = writeZip(paths.map(path => file(path, 'x')));

    expect(listZipEntries(zip).map(entry => entry.name)).toEqual(paths);
  });

  it('reads a name with no UTF-8 flag as Latin-1 when it is not valid UTF-8', () => {
    const zip = writeZip([file('aXb.svg', 'x')]);
    zip[centralHeaderOf(zip, 0) + 46 + 1] = 0xe9;

    expect(listZipEntries(zip)[0].name).toBe('aéb.svg');
  });

  it('reports each entry as declared, with the encryption and directory marks', () => {
    const zip = writeZip([file('folder/', ''), file('folder/a.svg', COMPRESSIBLE)]);

    const [directory, entry] = listZipEntries(zip);

    expect(directory.isDirectory).toBe(true);
    expect(entry).toMatchObject({
      name: 'folder/a.svg',
      size: COMPRESSIBLE.length,
      compression: 8,
      encrypted: false,
      isDirectory: false,
    });
  });

  it('lists entries without inflating them', () => {
    const zip = writeZip([file('a.svg', COMPRESSIBLE), file('b.svg', COMPRESSIBLE)]);
    const damaged = copyOf(zip);
    damaged.fill(0xff, compressedDataOf(zip, 0), compressedDataOf(zip, 0) + 8);

    expect(listZipEntries(damaged).map(entry => entry.size)).toEqual([
      COMPRESSIBLE.length,
      COMPRESSIBLE.length,
    ]);
    expect(codeOf(() => inflateAll(damaged))).toBe('corrupt');
  });

  it('reports an encrypted entry and an unsupported method without throwing', () => {
    const zip = writeZip([file('a.svg', 'x'), file('b.svg', 'y')]);
    const marked = copyOf(zip);
    view(marked).setUint16(centralHeaderOf(zip, 0) + 8, 1, true);
    view(marked).setUint16(centralHeaderOf(zip, 1) + 10, 14, true);

    const [first, second] = listZipEntries(marked);

    expect(first.encrypted).toBe(true);
    expect(second.compression).toBe(14);
  });
});

describe('inflateZipEntries', () => {
  it('inflates only the entries it is given, in that order', () => {
    const zip = writeZip([file('a.svg', 'first'), file('b.svg', 'second'), file('c.svg', 'third')]);
    const entries = listZipEntries(zip);

    const contents = inflateZipEntries(zip, [entries[2], entries[0]], NO_LIMITS);

    expect(contents.map(textOf)).toEqual(['third', 'first']);
  });

  it('is not troubled by a damaged entry it was not asked for', () => {
    const zip = writeZip([file('a.svg', COMPRESSIBLE), file('b.svg', 'fine')]);
    const damaged = copyOf(zip);
    damaged.fill(0xff, compressedDataOf(zip, 0), compressedDataOf(zip, 0) + 8);
    const entries = listZipEntries(damaged);

    expect(textOf(inflateZipEntries(damaged, [entries[1]], NO_LIMITS)[0])).toBe('fine');
  });

  it('inflates a larger entry that takes many slices', () => {
    const big = new Uint8Array(200000).map((_, i) => (i * 31 + Math.floor(i / 256)) % 251);
    const zip = writeZip([{ path: 'big.json', bytes: big }]);

    expect(Array.from(inflateAll(zip)[0])).toEqual(Array.from(big));
  });

  it('fails an entry that declares fewer bytes than it inflates to', () => {
    const zip = writeZip([file('a.svg', COMPRESSIBLE)]);

    expect(codeOf(() => inflateAll(withDeclaredSize(zip, 0, 10)))).toBe('corrupt');
  });

  it('fails an entry that declares more bytes than it inflates to', () => {
    const zip = writeZip([file('a.svg', COMPRESSIBLE)]);

    expect(codeOf(() => inflateAll(withDeclaredSize(zip, 0, COMPRESSIBLE.length + 1)))).toBe('corrupt');
  });

  it('fails a stored entry whose declared size is not its stored size', () => {
    const zip = writeZip([file('a.png', 'twelve bytes')]);

    expect(codeOf(() => inflateAll(withDeclaredSize(zip, 0, 5)))).toBe('corrupt');
    expect(codeOf(() => inflateAll(withDeclaredSize(zip, 0, 50)))).toBe('corrupt');
  });

  it('fails a bomb that declares a few bytes without inflating it all', () => {
    const zip = writeZip([{ path: 'bomb.svg', bytes: new Uint8Array(5000000) }]);
    const entry = listZipEntries(zip)[0];
    const lying = withDeclaredSize(zip, 0, 100);

    expect(entry.compressedSize).toBeLessThan(20000);
    expect(codeOf(() => inflateAll(lying))).toBe('corrupt');
  });

  it('refuses an entry over the per-entry cap before inflating it', () => {
    const zip = writeZip([file('a.svg', COMPRESSIBLE)]);
    const damaged = copyOf(zip);
    damaged.fill(0xff, compressedDataOf(zip, 0), compressedDataOf(zip, 0) + 8);

    const code = codeOf(() =>
      inflateAll(damaged, { maxEntryBytes: COMPRESSIBLE.length - 1, maxTotalBytes: 1e9 }),
    );

    expect(code).toBe('tooLarge');
  });

  it('refuses a declared size over the cap even when it is a lie', () => {
    const zip = writeZip([file('a.svg', 'x')]);

    const code = codeOf(() =>
      inflateAll(withDeclaredSize(zip, 0, 4000000000), { maxEntryBytes: 1000, maxTotalBytes: 1e9 }),
    );

    expect(code).toBe('tooLarge');
  });

  it('refuses entries that together pass the total cap', () => {
    const zip = writeZip([file('a.svg', 'x'.repeat(60)), file('b.svg', 'y'.repeat(60))]);

    expect(codeOf(() => inflateAll(zip, { maxEntryBytes: 100, maxTotalBytes: 119 }))).toBe('tooLarge');
  });

  it('accepts sizes exactly at the caps', () => {
    const zip = writeZip([file('a.svg', 'x'.repeat(60)), file('b.svg', 'y'.repeat(60))]);

    expect(inflateAll(zip, { maxEntryBytes: 60, maxTotalBytes: 120 })).toHaveLength(2);
  });

  it('counts only the entries asked for against the total cap', () => {
    const zip = writeZip([file('a.svg', 'x'.repeat(60)), file('b.svg', 'y'.repeat(60))]);
    const entries = listZipEntries(zip);

    expect(inflateZipEntries(zip, [entries[0]], { maxEntryBytes: 60, maxTotalBytes: 60 })).toHaveLength(1);
  });

  it('refuses an encrypted entry', () => {
    const zip = writeZip([file('a.svg', 'x')]);
    const marked = copyOf(zip);
    view(marked).setUint16(centralHeaderOf(zip, 0) + 8, 1, true);

    expect(codeOf(() => inflateAll(marked))).toBe('encrypted');
  });

  it('refuses an entry with a compression method other than stored or deflate', () => {
    const zip = writeZip([file('a.svg', 'x')]);
    const marked = copyOf(zip);
    view(marked).setUint16(centralHeaderOf(zip, 0) + 10, 14, true);

    expect(codeOf(() => inflateAll(marked))).toBe('corrupt');
  });

  it('fails an entry whose data is cut short', () => {
    const zip = writeZip([file('a.svg', COMPRESSIBLE), file('b.svg', COMPRESSIBLE)]);
    const entry = listZipEntries(zip)[0];
    const half = withCompressedSize(zip, 0, Math.floor(entry.compressedSize / 2));

    expect(codeOf(() => inflateAll(half))).toBe('corrupt');
  });

  it('fails an entry whose compressed size runs past the end of the file', () => {
    const zip = writeZip([file('a.svg', COMPRESSIBLE)]);

    expect(codeOf(() => inflateAll(withCompressedSize(zip, 0, zip.length)))).toBe('corrupt');
  });

  it('fails an entry whose local header is not where the directory says', () => {
    const zip = writeZip([file('a.svg', COMPRESSIBLE)]);
    const damaged = copyOf(zip);
    damaged[0] = 0;

    expect(codeOf(() => inflateAll(damaged))).toBe('corrupt');
  });

  it('fails an entry of deflate data that is not valid', () => {
    const zip = writeZip([file('a.svg', COMPRESSIBLE)]);
    const damaged = copyOf(zip);
    damaged.fill(0xff, compressedDataOf(zip, 0), compressedDataOf(zip, 0) + 4);

    const code = codeOf(() => inflateAll(damaged));

    expect(code).toBe('corrupt');
  });
});

describe('listZipEntries on unreadable input', () => {
  const zip = writeZip([file('a.svg', COMPRESSIBLE), file('b.json', COMPRESSIBLE)]);

  it.each([
    ['an empty array', new Uint8Array(0)],
    ['text', bytesOf('question;answer\nhello;world\n')],
    ['a short array', new Uint8Array([0x50, 0x4b, 0x03, 0x04])],
    ['a zip with its end cut off', zip.slice(0, zip.length - 10)],
    ['half a zip', zip.slice(0, Math.floor(zip.length / 2))],
    ['a zip with only its start', zip.slice(0, 40)],
  ])('fails %s as corrupt', (_name, bytes) => {
    expect(codeOf(() => listZipEntries(bytes))).toBe('corrupt');
  });

  it('fails a central directory that points outside the file', () => {
    const damaged = copyOf(zip);
    view(damaged).setUint32(endRecordOf(zip) + 16, zip.length, true);

    expect(codeOf(() => listZipEntries(damaged))).toBe('corrupt');
  });

  it('fails a central directory entry with a wrong signature', () => {
    const damaged = copyOf(zip);
    damaged[centralHeaderOf(zip, 1)] = 0;

    expect(codeOf(() => listZipEntries(damaged))).toBe('corrupt');
  });

  it('fails an entry count the directory cannot hold', () => {
    const damaged = copyOf(zip);
    view(damaged).setUint16(endRecordOf(zip) + 8, 500, true);
    view(damaged).setUint16(endRecordOf(zip) + 10, 500, true);

    expect(codeOf(() => listZipEntries(damaged))).toBe('corrupt');
  });

  it('fails a zip64 archive, which it does not read', () => {
    const damaged = copyOf(zip);
    view(damaged).setUint16(endRecordOf(zip) + 8, 0xffff, true);
    view(damaged).setUint16(endRecordOf(zip) + 10, 0xffff, true);

    expect(codeOf(() => listZipEntries(damaged))).toBe('corrupt');
  });

  it('fails an archive that spans disks', () => {
    const damaged = copyOf(zip);
    view(damaged).setUint16(endRecordOf(zip) + 4, 1, true);

    expect(codeOf(() => listZipEntries(damaged))).toBe('corrupt');
  });

  it('throws only ZipError, whatever the bytes', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const damaged = copyOf(zip);
      damaged[(seed * 37) % damaged.length] = seed * 5;
      damaged[(seed * 91) % damaged.length] = 255 - seed;

      const code = codeOf(() => inflateAll(damaged));

      expect(code === undefined || ['corrupt', 'encrypted', 'tooLarge'].includes(code)).toBe(true);
    }
  });

  it('carries a message and a name on the error', () => {
    let caught: unknown;
    try {
      listZipEntries(new Uint8Array(3));
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ZipError);
    expect((caught as ZipError).name).toBe('ZipError');
    expect((caught as ZipError).message).not.toBe('');
  });
});

describe('hasZipSignature', () => {
  it('recognises a zip with files and an empty zip', () => {
    expect(hasZipSignature(writeZip([file('a.svg', 'x')]))).toBe(true);
    expect(hasZipSignature(writeZip([]))).toBe(true);
  });

  it('recognises the four bytes alone', () => {
    expect(hasZipSignature(new Uint8Array([0x50, 0x4b, 0x03, 0x04]))).toBe(true);
  });

  it.each([
    ['a CSV', bytesOf('question;answer\n')],
    ['JSON', bytesOf('{"format":"easy-flashcards-deck"}')],
    ['PK text', bytesOf('PK')],
    ['a central directory header', new Uint8Array([0x50, 0x4b, 0x01, 0x02])],
    ['three bytes', new Uint8Array([0x50, 0x4b, 0x03])],
    ['nothing', new Uint8Array(0)],
  ])('does not recognise %s', (_name, bytes) => {
    expect(hasZipSignature(bytes)).toBe(false);
  });
});

describe('bytesToBase64 and base64ToBytes', () => {
  it.each([0, 1, 2, 3, 4, 5, 6, 7, 100, 1001])('matches the standard encoding for %i bytes', length => {
    const bytes = new Uint8Array(length).map((_, i) => (i * 53 + 17) % 256);
    const expected = Buffer.from(bytes).toString('base64');

    expect(bytesToBase64(bytes)).toBe(expected);
    expect(Array.from(base64ToBytes(expected))).toEqual(Array.from(bytes));
  });

  it('round-trips every byte value', () => {
    const bytes = new Uint8Array(256).map((_, i) => i);

    expect(Array.from(base64ToBytes(bytesToBase64(bytes)))).toEqual(Array.from(bytes));
  });

  it('round-trips a large array, past the size of one conversion step', () => {
    const bytes = new Uint8Array(100000).map((_, i) => (i * 131 + Math.floor(i / 128)) % 256);

    const text = bytesToBase64(bytes);

    expect(text).toBe(Buffer.from(bytes).toString('base64'));
    expect(Array.from(base64ToBytes(text))).toEqual(Array.from(bytes));
  });

  it('encodes a view of a larger buffer from its own start', () => {
    const buffer = new Uint8Array([9, 9, 1, 2, 3, 9]);

    expect(bytesToBase64(buffer.subarray(2, 5))).toBe('AQID');
  });

  it('ignores whitespace and line breaks', () => {
    expect(Array.from(base64ToBytes('AQ ID\r\nBA==\n'))).toEqual([1, 2, 3, 4]);
  });

  it('reads text without its padding', () => {
    expect(Array.from(base64ToBytes('AQIDBA'))).toEqual([1, 2, 3, 4]);
  });

  it.each(['a', 'ab=', 'abcd=', 'a*bc', '=abc', 'ab=c', 'abc===', 'é123'])('throws on %s', text => {
    expect(() => base64ToBytes(text)).toThrow();
  });

  it('carries a zip through text and back', () => {
    const zip = writeZip([file('deck.json', COMPRESSIBLE)]);

    const back = base64ToBytes(bytesToBase64(zip));

    expect(textOf(inflateAll(back)[0])).toBe(COMPRESSIBLE);
  });
});

describe('utf8Encode and utf8Decode', () => {
  const samples = ['', 'plain ascii', 'café', 'Äpfel und Öl', '日本語のカード', '🙂 emoji 👍🏽', 'a\u0000b'];

  it.each(samples)('matches the standard encoding of %j', text => {
    expect(Array.from(utf8Encode(text))).toEqual(Array.from(Buffer.from(text, 'utf8')));
    expect(utf8Decode(utf8Encode(text))).toBe(text);
  });

  it('round-trips text longer than one conversion step, with astral characters on its edges', () => {
    const text = 'é🙂日'.repeat(9000);

    expect(utf8Decode(utf8Encode(text))).toBe(text);
  });

  it('encodes a lone surrogate as U+FFFD', () => {
    expect(Array.from(utf8Encode('a\ud800b'))).toEqual([0x61, 0xef, 0xbf, 0xbd, 0x62]);
    expect(Array.from(utf8Encode('\udc00'))).toEqual([0xef, 0xbf, 0xbd]);
    expect(Array.from(utf8Encode('x\ud83d'))).toEqual([0x78, 0xef, 0xbf, 0xbd]);
  });

  it('keeps a byte order mark as U+FEFF and writes none', () => {
    expect(utf8Decode(new Uint8Array([0xef, 0xbb, 0xbf, 0x61]))).toBe('\ufeffa');
    expect(Array.from(utf8Encode('a'))).toEqual([0x61]);
  });

  it.each([
    ['a lone continuation byte', [0x80]],
    ['an invalid lead byte', [0xff, 0x41]],
    ['an overlong two-byte form', [0xc0, 0x80]],
    ['an overlong three-byte form', [0xe0, 0x80, 0x80]],
    ['a surrogate', [0xed, 0xa0, 0x80]],
    ['a code point above U+10FFFF', [0xf4, 0x90, 0x80, 0x80]],
    ['a sequence cut at the end', [0x41, 0xe2, 0x82]],
    ['a lead byte cut by an ASCII byte', [0xe2, 0x82, 0x41]],
    ['a four-byte form cut short', [0xf0, 0x9f, 0x99]],
    ['a lead byte alone', [0xc3]],
  ])('decodes %s as the standard decoder does', (_name, values) => {
    const bytes = new Uint8Array(values);

    expect(utf8Decode(bytes)).toBe(new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes));
    expect(utf8Decode(bytes)).toContain('\ufffd');
  });
});
