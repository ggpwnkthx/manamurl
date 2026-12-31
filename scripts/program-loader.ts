import { closeSync, openSync, readSync, writeSync } from "node:fs";
import { failure, type Outcome, success } from "../src/shared/outcome";

const PROGRAM_HEADER_INTERP = 3; // PT_INTERP of the ELF format
const PROGRAM_HEADER_SIZE = 56;

type LoaderPlace = { offset: number; size: number };

function readAt(file: number, offset: number, size: number): Buffer {
  const bytes = Buffer.alloc(size);
  const count = readSync(file, bytes, 0, size, offset);
  return bytes.subarray(0, count);
}

function findLoader(file: number): LoaderPlace | undefined {
  const head = readAt(file, 0, 64);
  // 0x7f "ELF", 64-bit, little-endian
  if (head.length < 64 || head.readUInt32BE(0) !== 0x7f454c46 || head[4] !== 2 || head[5] !== 1) {
    return undefined;
  }
  const start = Number(head.readBigUInt64LE(32));
  const count = head.readUInt16LE(56);
  for (let index = 0; index < count; index += 1) {
    const header = readAt(file, start + index * PROGRAM_HEADER_SIZE, PROGRAM_HEADER_SIZE);
    if (header.length === PROGRAM_HEADER_SIZE && header.readUInt32LE(0) === PROGRAM_HEADER_INTERP) {
      return {
        offset: Number(header.readBigUInt64LE(8)),
        size: Number(header.readBigUInt64LE(32)),
      };
    }
  }
  return undefined;
}

export function programLoader(path: string): Outcome<string, "no_loader"> {
  const file = openSync(path, "r");
  try {
    const place = findLoader(file);
    if (place === undefined) {
      return failure("no_loader", `${path} is not a program with a loader`);
    }
    const text = readAt(file, place.offset, place.size).toString("latin1");
    return success(text.replace(/\0+$/, ""));
  } finally {
    closeSync(file);
  }
}

// The compiler copies the installed bun, with the path of its loader. A bun of some package managers has
// a loader that is only on that machine, and then no container can start the program.
export function setProgramLoader(
  path: string,
  loader: string,
): Outcome<true, "no_loader" | "loader_too_long"> {
  const file = openSync(path, "r+");
  try {
    const place = findLoader(file);
    if (place === undefined) {
      return failure("no_loader", `${path} is not a program with a loader`);
    }
    if (loader.length + 1 > place.size) {
      return failure("loader_too_long", `${path} has no space for the loader ${loader}`);
    }
    const bytes = Buffer.alloc(place.size);
    bytes.write(loader, "latin1");
    writeSync(file, bytes, 0, bytes.length, place.offset);
    return success(true);
  } finally {
    closeSync(file);
  }
}
