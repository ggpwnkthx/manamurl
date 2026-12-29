function elapsedText(ageSeconds: number): string {
  if (ageSeconds >= 3600) {
    return `${Math.floor(ageSeconds / 3600)} h`;
  }
  if (ageSeconds >= 60) {
    return `${Math.floor(ageSeconds / 60)} min`;
  }
  return `${ageSeconds} s`;
}

export function refreshLines(
  view: { refreshedAt: number; failure?: string },
  now: number,
): string[] {
  const ageSeconds = Math.max(0, Math.floor((now - view.refreshedAt) / 1000));
  const lines = [`commits of the origin: read ${elapsedText(ageSeconds)} ago`];
  if (view.failure !== undefined) {
    lines.push(`last refresh failed: ${view.failure}`);
    lines.push(`last successful refresh: ${new Date(view.refreshedAt).toISOString()}`);
  }
  return lines;
}
