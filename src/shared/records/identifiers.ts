import { z } from "zod";
import type { Clock } from "../clock";
import type { IdSource } from "../id-source";

const SHORT_ID_MESSAGE = "short identifier: 10 of 0-9 and a-f";
const LONG_ID_MESSAGE = "long identifier: 32 of 0-9 and a-f";
const NAME_MESSAGE = "1 to 40 of a-z, 0-9 and -, no hyphen at an end, no two hyphens together";
const NO_CONTROL_MESSAGE = "1 to 100 characters without control characters";
const HYPHEN_START_31_MESSAGE = "1 to 31 of a-z, 0-9 and -, no hyphen at the start";

export const ShortId: z.ZodType<string> = z.string().regex(/^[0-9a-f]{10}$/, SHORT_ID_MESSAGE);

export const HostId: z.ZodType<string> = z
  .string()
  .regex(/^(?:[0-9a-f]{10}|local)$/, "host identifier: a short identifier or local");

export const DiscoveryId: z.ZodType<string> = z
  .string()
  .regex(/^[a-z0-9]{6,32}$/, "discovery identifier: 6 to 32 of a-z and 0-9");

export const LongId: z.ZodType<string> = z.string().regex(/^[0-9a-f]{32}$/, LONG_ID_MESSAGE);

export const OperationId: z.ZodType<string> = z
  .string()
  .regex(/^[0-9a-f]{32}$/, "operation identifier: 32 of 0-9 and a-f");

export const WorkspaceName: z.ZodType<string> = z
  .string()
  .regex(
    /^(?!.*--)(?:[a-z0-9]|[a-z0-9][a-z0-9-]{0,38}[a-z0-9])$/,
    `workspace name: ${NAME_MESSAGE}`,
  );

export const TaskName: z.ZodType<string> = z
  .string()
  .regex(/^(?!.*--)(?:[a-z0-9]|[a-z0-9][a-z0-9-]{0,38}[a-z0-9])$/, `task name: ${NAME_MESSAGE}`);

function hasControlCharacter(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0);
    if (code !== undefined && (code <= 0x1f || (code >= 0x7f && code <= 0x9f))) {
      return true;
    }
  }
  return false;
}

function hasLengthBetween(value: string, minimum: number, maximum: number): boolean {
  const length = [...value].length;
  return length >= minimum && length <= maximum && !hasControlCharacter(value);
}

export const ProjectName: z.ZodType<string> = z
  .string()
  .refine((value) => hasLengthBetween(value, 1, 100), `project name: ${NO_CONTROL_MESSAGE}`);

export const HostName: z.ZodType<string> = z
  .string()
  .refine((value) => hasLengthBetween(value, 1, 100), `host name: ${NO_CONTROL_MESSAGE}`);

export const LibrarySkillName: z.ZodType<string> = z
  .string()
  .regex(
    /^[a-z0-9][a-z0-9-]{0,63}$/,
    "library skill name: 1 to 64 of a-z, 0-9 and -, no hyphen at the start",
  );

export const PublicSkillName: z.ZodType<string> = z
  .string()
  .regex(
    /^(?=[\s\S]{5,512}$)[^/\s]+\/[^/\s]+\/[^/\s]+$/,
    "public skill name: owner/repo/name, at most 512 characters",
  );

export const HarnessId: z.ZodType<string> = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{0,30}$/, `harness identifier: ${HYPHEN_START_31_MESSAGE}`);

export const ProviderId: z.ZodType<string> = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{0,30}$/, `provider identifier: ${HYPHEN_START_31_MESSAGE}`);

export const BranchName: z.ZodType<string> = z
  .string()
  .refine((value) => hasLengthBetween(value, 1, 201), "branch name: 1 to 201 characters");

function hexOf(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) {
    text += byte.toString(16).padStart(2, "0");
  }
  return text;
}

export function newShortId(ids: IdSource): string {
  return hexOf(ids.randomBytes(5));
}

export function newLongId(ids: IdSource): string {
  return hexOf(ids.randomBytes(16));
}

export function newOperationId(ids: IdSource, clock: Clock): string {
  const time = clock.now().toString(16).padStart(12, "0");
  return `${time}${hexOf(ids.randomBytes(10))}`;
}
