import type { Secret } from "../../shared/secret";

export interface SecretRegistry {
  add(secret: Secret): void;
  redact(text: string): string;
}

export function createSecretRegistry(): SecretRegistry {
  let secrets: string[] = [];

  return {
    add(secret: Secret): void {
      const value = secret.reveal();
      if (value.length === 0 || secrets.includes(value)) {
        return;
      }
      secrets = [...secrets, value].sort((left, right) => right.length - left.length);
    },

    redact(text: string): string {
      let result = text;
      for (const secret of secrets) {
        result = result.replaceAll(secret, "[secret]");
      }
      return result;
    },
  };
}
