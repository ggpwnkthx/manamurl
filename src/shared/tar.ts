import { Bug } from "./bug";

const BLOCK_SIZE = 512;
const END_SIZE = 1024;
const encoder = new TextEncoder();

function validatePath(path: string): void {
  if (path.startsWith("/")) {
    throw new Bug(`tar path starts with /: ${path}`);
  }
  if (path.includes("..")) {
    throw new Bug(`tar path contains ..: ${path}`);
  }
  if (path.length > 100 || encoder.encode(path).byteLength > 100) {
    throw new Bug(`tar path is longer than 100 bytes: ${path}`);
  }
}

function paddedLength(size: number): number {
  if (size === 0) {
    return 0;
  }
  return Math.ceil(size / BLOCK_SIZE) * BLOCK_SIZE;
}

function writeOctal(header: Uint8Array, offset: number, length: number, value: number): void {
  const digits = value.toString(8);
  if (digits.length > length - 1) {
    throw new Bug(`tar number ${value} does not fit in a field of ${length} bytes`);
  }
  const text = digits.padStart(length - 1, "0");
  for (let index = 0; index < text.length; index++) {
    header[offset + index] = text.charCodeAt(index);
  }
  header[offset + length - 1] = 0;
}

function makeHeader(
  file: { path: string; mode: number; contents: Uint8Array },
  pathBytes: Uint8Array,
): Uint8Array {
  const header = new Uint8Array(BLOCK_SIZE);
  header.set(pathBytes, 0);
  writeOctal(header, 100, 8, file.mode & 0o7777);
  writeOctal(header, 108, 8, 0);
  writeOctal(header, 116, 8, 0);
  writeOctal(header, 124, 12, file.contents.byteLength);
  writeOctal(header, 136, 12, 0);
  header.fill(0x20, 148, 156);
  header[156] = 0x30;
  header.set([0x75, 0x73, 0x74, 0x61, 0x72, 0x00], 257);
  header.set([0x30, 0x30], 263);
  writeOctal(header, 329, 8, 0);
  writeOctal(header, 337, 8, 0);

  let checksum = 0;
  for (const byte of header) {
    checksum += byte;
  }
  const checksumText = checksum.toString(8).padStart(6, "0");
  for (let index = 0; index < checksumText.length; index++) {
    header[148 + index] = checksumText.charCodeAt(index);
  }
  header[154] = 0;
  header[155] = 0x20;
  return header;
}

export function makeTar(
  files: readonly { path: string; mode: number; contents: Uint8Array }[],
): Uint8Array {
  for (const file of files) {
    validatePath(file.path);
  }
  let total = END_SIZE;
  for (const file of files) {
    total += BLOCK_SIZE + paddedLength(file.contents.byteLength);
  }
  const archive = new Uint8Array(total);
  let offset = 0;
  for (const file of files) {
    const pathBytes = encoder.encode(file.path);
    const header = makeHeader(file, pathBytes);
    archive.set(header, offset);
    offset += BLOCK_SIZE;
    archive.set(file.contents, offset);
    offset += paddedLength(file.contents.byteLength);
  }
  return archive;
}
