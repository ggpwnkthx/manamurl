import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { createRefresher } from "../controller/git-flow/refresh";
import type { ManamurlDirectories } from "../controller/installation/directories";
import { openProjectRecords } from "../controller/projects/project-records";
import type { ProjectServiceDeps } from "../controller/projects/project-service";
import { openStore } from "../controller/store/store";
import { assertNever, Bug } from "../shared/bug";
import { failure } from "../shared/outcome";
import { ALL_RECORD_KINDS } from "../shared/records/all-kinds";
import { SequenceIdSource, TestClock } from "./test-clock";

class IncrementingSequenceIdSource extends SequenceIdSource {
  private next = 0;

  override randomBytes(count: number): Uint8Array {
    const bytes = new Uint8Array(count);
    let value = this.next;
    this.next += 1;
    for (let index = 0; index < count; index++) {
      bytes[index] = value % 256;
      value = Math.floor(value / 256);
    }
    return bytes;
  }
}

function directoriesUnder(home: string): ManamurlDirectories {
  return {
    config: join(home, "config"),
    state: join(home, "state"),
    data: join(home, "data"),
    controlSockets: join(home, "control-sockets"),
  };
}

export async function testProjectDeps(
  home: string,
  change?: Partial<ProjectServiceDeps>,
): Promise<ProjectServiceDeps> {
  await mkdir(home, { recursive: true, mode: 0o700 });
  const directories = change?.directories ?? directoriesUnder(home);
  for (const path of [
    directories.config,
    directories.state,
    directories.data,
    directories.controlSockets,
  ]) {
    await mkdir(path, { recursive: true, mode: 0o700 });
  }
  const clock = change?.clock ?? new TestClock(1_000_000);
  const ids = change?.ids ?? new IncrementingSequenceIdSource();

  let store = change?.store;
  let records = change?.records;
  if (store === undefined) {
    const opened = await openStore({
      stateDirectory: directories.state,
      kinds: ALL_RECORD_KINDS,
      clock,
    });
    switch (opened.kind) {
      case "success":
        store = opened.value;
        break;
      case "failure":
        throw new Bug(`store did not open: ${opened.reason}`);
      case "unknown":
        throw new Bug(`store did not open: ${opened.cause}`);
      default:
        return assertNever(opened);
    }
  }
  if (records === undefined) {
    records = openProjectRecords(store);
  }
  const refresher =
    change?.refresher ??
    createRefresher({
      clock,
      records,
      directories,
      countRunning: () => 0,
    });

  return {
    records,
    store,
    directories,
    clock,
    ids,
    hostIds: change?.hostIds ?? (() => ["local"]),
    engineOf: change?.engineOf ?? (() => failure("host_not_online", "The host is not online.")),
    refresher,
    harnessDestinations: change?.harnessDestinations ?? (() => []),
  };
}
