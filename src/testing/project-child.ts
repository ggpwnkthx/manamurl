import { startController } from "../controller/components/start-controller";
import { assertNever } from "../shared/bug";
import { systemClock } from "../shared/clock";
import { systemIdSource } from "../shared/id-source";

const source = process.argv[2];
if (source === undefined) {
  process.stderr.write("usage: bun src/testing/project-child.ts <source>\n");
  process.exit(1);
}

const started = await startController({
  env: process.env,
  clock: systemClock,
  ids: systemIdSource,
});
if (started.kind !== "success") {
  process.stdout.write("REFUSED start_failed\n");
  process.exit(1);
}
const controller = started.value;

const stopRequested = new Promise<void>((resolve) => {
  process.once("SIGTERM", resolve);
});
process.stdout.write("READY\n");

const added = await controller.projects.add({ kind: "person" }, { source });
switch (added.kind) {
  case "success":
    process.stdout.write(`ADDED ${added.value.id}\n`);
    break;
  case "failure":
    process.stdout.write(`REFUSED ${added.reason}\n`);
    break;
  case "unknown":
    process.stdout.write(`REFUSED ${added.cause}\n`);
    break;
  default:
    assertNever(added);
}

await stopRequested;
await controller.stop();
process.exit(0);
