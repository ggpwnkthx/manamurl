export function requirePublicAccess(host: string, env: Record<string, string | undefined>): void {
  if (env.MANAMURL_ALLOW_PUBLIC !== "1") {
    process.stderr.write(`Set MANAMURL_ALLOW_PUBLIC=1 to contact ${host}.\n`);
    process.exit(1);
  }
}
