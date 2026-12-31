import { readServerContact } from "../controller/data-model/server-contact";
import { assertNever, Bug } from "../shared/bug";
import type { IdSource } from "../shared/id-source";
import { parseSecret, type Secret } from "../shared/secret";

export type TokenState = { kind: "ready"; token: Secret } | { kind: "closed"; cause: string };

export async function loadServerToken(path: string, ids: IdSource): Promise<TokenState> {
  const read = await readServerContact(path);
  switch (read.kind) {
    case "failure":
    case "unknown":
      return { kind: "closed", cause: read.message };
    case "success":
      break;
    default:
      return assertNever(read);
  }
  if (read.value.found) {
    return { kind: "ready", token: read.value.item.token };
  }

  const text = Buffer.from(ids.randomBytes(32)).toString("base64url");
  const secret = parseSecret(text);
  switch (secret.kind) {
    case "failure":
    case "unknown":
      throw new Bug("A server token made from random bytes is empty.");
    case "success":
      return { kind: "ready", token: secret.value };
    default:
      return assertNever(secret);
  }
}
