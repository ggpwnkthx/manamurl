import { readFile } from "node:fs/promises";
import { failure, type Outcome, success } from "../../shared/outcome";

const CERTIFICATE_BLOCK = /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g;

export async function readCertificateFile(
  path: string,
): Promise<Outcome<string[], "file_not_readable" | "no_certificate">> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch {
    return failure("file_not_readable", `The certificate file ${path} is not readable.`);
  }
  if (text.includes("PRIVATE KEY")) {
    return failure(
      "no_certificate",
      `The file ${path} has a private key. It must contain certificates only.`,
    );
  }
  const certificates = text.match(CERTIFICATE_BLOCK) ?? [];
  if (certificates.length === 0) {
    return failure("no_certificate", `The file ${path} has no certificate.`);
  }
  return success(certificates);
}
