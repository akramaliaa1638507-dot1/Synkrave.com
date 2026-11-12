import { deflateRawSync } from "node:zlib";
import type { ExportBundle, ExportFile } from "./export-bundle";

/**
 * Minimal ZIP writer with no dependencies.
 *
 *   bundleToZip(bundle)  -> Buffer of a .zip whose files sit inside one "<slug>/" folder
 *   createZip(files, root?)  -> the same for any list of files
 *
 * Why hand-written: export bundles are small (see EXPORT_LIMITS, at most 5 MB in 200 files),
 * so the plain ZIP format is enough. No ZIP64, no streaming, no encryption. That keeps the
 * backend's dependency list unchanged.
 *
 * Output is deterministic: every entry carries the fixed timestamp 1980-01-01 00:00, so the
 * same bundle always gives the same bytes. Names are UTF-8 (general-purpose flag bit 11).
 * Paths must already be validated by assembleBundle; createZip re-checks the two things that
 * would corrupt an archive (duplicate names and the 65535 entry cap).
 */

const SIG_LOCAL = 0x04034b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_END = 0x06054b50;

const VERSION_NEEDED = 20;
/** Made-by: host 3 (Unix) so the permission bits below are honoured, spec version 2.0. */
const VERSION_MADE_BY = (3 << 8) | 20;
const FLAG_UTF8 = 0x0800;
const METHOD_STORE = 0;
const METHOD_DEFLATE = 8;
/** 1980-01-01, the earliest date a ZIP can hold. */
const DOS_DATE = (0 << 9) | (1 << 5) | 1;
const DOS_TIME = 0;
/** Regular file, rw-r--r--, in the high 16 bits of the external attributes. */
const EXTERNAL_ATTRS = (0o100644 << 16) >>> 0;
const MAX_ENTRIES = 0xffff;

const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface Entry {
  name: Buffer;
  method: number;
  crc: number;
  compressed: Buffer;
  size: number;
  offset: number;
}

function localHeader(entry: Entry): Buffer {
  const header = Buffer.alloc(30);
  header.writeUInt32LE(SIG_LOCAL, 0);
  header.writeUInt16LE(VERSION_NEEDED, 4);
  header.writeUInt16LE(FLAG_UTF8, 6);
  header.writeUInt16LE(entry.method, 8);
  header.writeUInt16LE(DOS_TIME, 10);
  header.writeUInt16LE(DOS_DATE, 12);
  header.writeUInt32LE(entry.crc, 14);
  header.writeUInt32LE(entry.compressed.length, 18);
  header.writeUInt32LE(entry.size, 22);
  header.writeUInt16LE(entry.name.length, 26);
  header.writeUInt16LE(0, 28);
  return header;
}

function centralHeader(entry: Entry): Buffer {
  const header = Buffer.alloc(46);
  header.writeUInt32LE(SIG_CENTRAL, 0);
  header.writeUInt16LE(VERSION_MADE_BY, 4);
  header.writeUInt16LE(VERSION_NEEDED, 6);
  header.writeUInt16LE(FLAG_UTF8, 8);
  header.writeUInt16LE(entry.method, 10);
  header.writeUInt16LE(DOS_TIME, 12);
  header.writeUInt16LE(DOS_DATE, 14);
  header.writeUInt32LE(entry.crc, 16);
  header.writeUInt32LE(entry.compressed.length, 20);
  header.writeUInt32LE(entry.size, 24);
  header.writeUInt16LE(entry.name.length, 28);
  header.writeUInt16LE(0, 30); // extra length
  header.writeUInt16LE(0, 32); // comment length
  header.writeUInt16LE(0, 34); // disk number start
  header.writeUInt16LE(0, 36); // internal attributes
  header.writeUInt32LE(EXTERNAL_ATTRS, 38);
  header.writeUInt32LE(entry.offset, 42);
  return header;
}

function endRecord(entryCount: number, centralSize: number, centralOffset: number): Buffer {
  const record = Buffer.alloc(22);
  record.writeUInt32LE(SIG_END, 0);
  record.writeUInt16LE(0, 4); // this disk
  record.writeUInt16LE(0, 6); // disk with central directory
  record.writeUInt16LE(entryCount, 8);
  record.writeUInt16LE(entryCount, 10);
  record.writeUInt32LE(centralSize, 12);
  record.writeUInt32LE(centralOffset, 16);
  record.writeUInt16LE(0, 20); // comment length
  return record;
}

/** Deflate when it helps, store otherwise (tiny or already-compressed content). */
function pack(data: Buffer): { method: number; compressed: Buffer } {
  if (data.length === 0) {
    return { method: METHOD_STORE, compressed: data };
  }
  const deflated = deflateRawSync(data, { level: 9 });
  return deflated.length < data.length
    ? { method: METHOD_DEFLATE, compressed: deflated }
    : { method: METHOD_STORE, compressed: data };
}

/**
 * Builds a ZIP in memory. `rootFolder`, when given, is prepended to every path
 * ("acme-store" -> "acme-store/README.md") so unzipping never scatters files into the
 * current directory.
 */
export function createZip(files: ExportFile[], rootFolder: string = ""): Buffer {
  if (files.length > MAX_ENTRIES) {
    throw new Error("Too many files for a ZIP archive.");
  }

  const prefix = rootFolder === "" ? "" : `${rootFolder.replace(/\/+$/, "")}/`;
  const seen = new Set<string>();
  const parts: Buffer[] = [];
  const entries: Entry[] = [];
  let offset = 0;

  for (const file of files) {
    const fullName = `${prefix}${file.path}`;
    const key = fullName.toLowerCase();
    if (seen.has(key)) {
      throw new Error(`Duplicate ZIP entry: ${fullName}`);
    }
    seen.add(key);

    const data = Buffer.from(file.content, "utf8");
    const { method, compressed } = pack(data);
    const entry: Entry = {
      name: Buffer.from(fullName, "utf8"),
      method,
      crc: crc32(data),
      compressed,
      size: data.length,
      offset,
    };

    const header = localHeader(entry);
    parts.push(header, entry.name, compressed);
    offset += header.length + entry.name.length + compressed.length;
    entries.push(entry);
  }

  const centralOffset = offset;
  let centralSize = 0;
  for (const entry of entries) {
    const header = centralHeader(entry);
    parts.push(header, entry.name);
    centralSize += header.length + entry.name.length;
  }

  parts.push(endRecord(entries.length, centralSize, centralOffset));
  return Buffer.concat(parts);
}

/** The download for a project: every bundle file inside a "<slug>/" folder. */
export function bundleToZip(bundle: ExportBundle): Buffer {
  return createZip(bundle.files, bundle.slug);
}
