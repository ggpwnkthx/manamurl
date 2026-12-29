import { openSettingsFile } from "../../src/controller/settings/settings-file";
import { systemClock } from "../../src/shared/clock";

const path = process.argv[2];
if (path === undefined) {
  process.stderr.write("Usage: bun scripts/dev/write-setting.ts <path>\n");
  process.exitCode = 1;
} else {
  const file = openSettingsFile({
    path,
    clock: systemClock,
    onChange() {},
  });
  process.stdout.write("READY\n");
  for (let value = 1; ; value = value === 3650 ? 1 : value + 1) {
    await file.set({ kind: "person" }, "keptTextDays", value);
  }
}
