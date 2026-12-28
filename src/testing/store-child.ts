import type { StoreFaults } from "../controller/store/faults";
import { openStore } from "../controller/store/store";
import { systemClock } from "../shared/clock";
import { success } from "../shared/outcome";
import { TEST_KIND } from "./test-kind";

function printMessageAndExit(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

const stateDirectory = process.argv[2];
const action = process.argv[3];
const parameterText = process.argv[4];
if (stateDirectory === undefined || action === undefined || parameterText === undefined) {
  printMessageAndExit("usage: store-child.ts <state directory> write <n> | change <killAtWrite>");
}
const parameter = Number(parameterText);
if (!Number.isInteger(parameter) || parameter < 0) {
  printMessageAndExit(`invalid number: ${parameterText}`);
}

const faults: StoreFaults = {};
const opened = await openStore(
  action === "change"
    ? { stateDirectory, kinds: [TEST_KIND], clock: systemClock, faults }
    : { stateDirectory, kinds: [TEST_KIND], clock: systemClock },
);
if (opened.kind !== "success") {
  printMessageAndExit(opened.message);
}
const store = opened.value;

if (action === "write") {
  for (let index = 1; index <= parameter; index++) {
    const result = await store.put(TEST_KIND, { id: `r${index}`, text: "x", count: index });
    if (result.kind !== "success") {
      printMessageAndExit(result.message);
    }
    process.stdout.write(`confirmed ${index}\n`);
  }
  await store.close();
} else if (action === "change") {
  for (const id of ["a", "b", "c"]) {
    const result = await store.put(TEST_KIND, { id, text: "old", count: 0 });
    if (result.kind !== "success") {
      printMessageAndExit(result.message);
    }
  }
  if (parameter !== 0) {
    faults.killAtWrite = parameter;
  }
  const changed = await store.transact((tx) => {
    for (const id of ["a", "b", "c"]) {
      tx.put(TEST_KIND, { id, text: "new", count: 0 });
    }
    return success(true);
  });
  if (changed.kind !== "success") {
    printMessageAndExit(changed.message);
  }
  process.stdout.write("changed\n");
  await store.close();
} else {
  printMessageAndExit(`unknown action: ${action}`);
}
