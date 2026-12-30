import { systemClock } from "../../../shared/clock";
import { openOperationRecord } from "../../../supervisor/operation-record";

const [path, id, action] = process.argv.slice(2);

if (path === undefined || id === undefined || (action !== "begin" && action !== "end")) {
  process.stderr.write("usage: operation-child.ts <path> <id> <begin|end>\n");
  process.exit(1);
}

const opened = openOperationRecord(path, systemClock);
if (opened.kind !== "success") {
  process.stderr.write(`${opened.message}\n`);
  process.exit(1);
}

const record = opened.value;
const seen = record.begin(id, "test.change", { value: 1 });
if (seen.kind !== "success") {
  process.stderr.write(`${seen.message}\n`);
  process.exit(1);
}

if (action === "end") {
  const ended = record.end(id, { ok: true, result: 7 });
  if (ended.kind !== "success") {
    process.stderr.write(`${ended.message}\n`);
    process.exit(1);
  }
}

process.stdout.write("ready\n");
await new Promise(() => {});
