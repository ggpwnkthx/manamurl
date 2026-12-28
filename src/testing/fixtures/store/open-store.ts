import { openStore } from "../../../controller/store/store";
import { systemClock } from "../../../shared/clock";
import { TEST_KIND } from "../../test-kind";

function printMessageAndExit(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

const stateDirectory = process.argv[2] ?? "";
const opened = await openStore({
  stateDirectory,
  kinds: [TEST_KIND],
  clock: systemClock,
});

if (opened.kind !== "success") {
  printMessageAndExit(opened.message);
}
const store = opened.value;

const stored = await store.put(TEST_KIND, { id: "a", text: "x", count: 1 });
if (stored.kind !== "success") {
  printMessageAndExit(stored.message);
}
await store.close();
process.stdout.write("stored\n");
