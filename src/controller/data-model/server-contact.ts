import { z } from "zod";
import { assertNever } from "../../shared/bug";
import { ABSENT, type Found, failure, found, type Outcome, success } from "../../shared/outcome";
import { parseSecret, type Secret } from "../../shared/secret";
import { readPrivateFile, writePrivateFile } from "./private-file";

const serverContactSchema = z.strictObject({
  address: z.string(),
  token: z.string(),
});

export type ServerContact = { address: string; token: Secret };

const NOT_CORRECT_MESSAGE = "The server contact file is not correct.";

export async function readServerContact(
  path: string,
): Promise<Outcome<Found<ServerContact>, "not_readable" | "not_correct">> {
  const read = await readPrivateFile(path);
  switch (read.kind) {
    case "failure":
    case "unknown":
      return failure("not_readable", read.message);
    case "success":
      break;
    default:
      return assertNever(read);
  }
  if (!read.value.found) {
    return success(ABSENT);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(read.value.item);
  } catch {
    return failure("not_correct", NOT_CORRECT_MESSAGE);
  }
  const checked = serverContactSchema.safeParse(parsed);
  if (!checked.success) {
    return failure("not_correct", NOT_CORRECT_MESSAGE);
  }
  const secret = parseSecret(checked.data.token);
  switch (secret.kind) {
    case "failure":
    case "unknown":
      return failure("not_correct", NOT_CORRECT_MESSAGE);
    case "success":
      return success(found({ address: checked.data.address, token: secret.value }));
    default:
      return assertNever(secret);
  }
}

export async function writeServerContact(
  path: string,
  contact: ServerContact,
): Promise<Outcome<true, "not_writable">> {
  const text = JSON.stringify({ address: contact.address, token: contact.token.reveal() });
  return writePrivateFile(path, text);
}
