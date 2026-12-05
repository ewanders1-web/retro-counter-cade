/**
 * Read game files out of a .zip the player already has in memory.
 * Store and deflate only. Nothing here is fetched from the network.
 */

const MAX_ENTRIES = 64;
const MAX_BYTES = 64 * 1024 * 1024;

function asBytes(buffer) {
  if (buffer instanceof Uint8Array) return buffer;
  return new Uint8Array(buffer);
}

function findEocd(bytes) {
  const min = Math.max(0, bytes.length - 22 - 0xffff);
  for (let i = bytes.length - 22; i >= min; i -= 1) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      return i;
    }
  }
  return -1;
}

async function inflateEntry(bytes, view, entry) {
  const local = entry.localOffset;
  if (local + 30 > bytes.length || view.getUint32(local, true) !== 0x04034b50) {
    throw new Error("This zip couldn't be read.");
  }
  const nameLen = view.getUint16(local + 26, true);
  const extraLen = view.getUint16(local + 28, true);
  const start = local + 30 + nameLen + extraLen;
  const end = start + entry.compSize;
  if (end > bytes.length) throw new Error("This zip couldn't be read.");
  const compressed = bytes.subarray(start, end);
  if (entry.method === 0) return new Uint8Array(compressed).buffer;
  if (entry.method !== 8) throw new Error("This zip uses a compression the player can't open.");
  if (typeof DecompressionStream !== "function") {
    throw new Error("This browser can't open a compressed zip.");
  }
  const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const inflated = await new Response(stream).arrayBuffer();
  if (inflated.byteLength > MAX_BYTES) throw new Error("That file is too large to cache on this device.");
  return inflated;
}

function readCentralDirectory(bytes) {
  if (bytes.length < 22) throw new Error("This zip couldn't be read.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = findEocd(bytes);
  if (eocd < 0) throw new Error("This zip couldn't be read.");
  const count = view.getUint16(eocd + 10, true);
  const cdOffset = view.getUint32(eocd + 16, true);
  if (!count || count > MAX_ENTRIES || cdOffset > bytes.length) {
    throw new Error("This zip couldn't be read.");
  }
  const entries = [];
  let cursor = cdOffset;
  for (let index = 0; index < count; index += 1) {
    if (cursor + 46 > bytes.length || view.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error("This zip couldn't be read.");
    }
    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const compSize = view.getUint32(cursor + 20, true);
    const uncompSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = new TextDecoder("utf-8", { fatal: false }).decode(
      bytes.subarray(cursor + 46, cursor + 46 + nameLen),
    );
    cursor += 46 + nameLen + extraLen + commentLen;
    const base = name.split(/[/\\]/).pop();
    if (!base || name.endsWith("/") || base.startsWith(".") || name.includes("__MACOSX")) continue;
    entries.push({ name: base, flags, method, compSize, uncompSize, localOffset });
  }
  return { view, entries };
}

/** Names only. Arcade sets are identified from these and are not inflated. */
export async function listZip(buffer) {
  const bytes = asBytes(buffer);
  return readCentralDirectory(bytes).entries.map((entry) => entry.name);
}

export async function readZip(buffer) {
  const bytes = asBytes(buffer);
  const { view, entries } = readCentralDirectory(bytes);

  const files = [];
  for (const entry of entries) {
    if (entry.flags & 1) throw new Error("Password-protected zips aren't supported.");
    if (entry.compSize === 0xffffffff || entry.uncompSize === 0xffffffff) {
      throw new Error("This zip uses a format the player can't open.");
    }
    if (entry.uncompSize > MAX_BYTES) throw new Error("That file is too large to cache on this device.");
    if (!entry.uncompSize && !entry.compSize) continue;
    const data = await inflateEntry(bytes, view, entry);
    files.push({ name: entry.name, data });
  }
  return files;
}
