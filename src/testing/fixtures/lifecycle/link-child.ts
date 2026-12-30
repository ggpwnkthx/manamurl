import { openHostStream } from "../../../controller/transport/host-command";
import { WorkspaceLink } from "../../../controller/transport/workspace-link";
import { systemClock } from "../../../shared/clock";

const [program, main, controllerId] = process.argv.slice(2);
if (program === undefined || main === undefined || controllerId === undefined) {
  process.stderr.write("usage: link-child.ts <engine-program> <main-container> <controller-id>\n");
  process.exit(1);
}

const link = new WorkspaceLink({
  controllerId,
  open: () =>
    openHostStream({ kind: "local" }, [
      program,
      "exec",
      "-i",
      main,
      "/opt/manamurl/bin/manamurl",
      "connect",
    ]),
  clock: systemClock,
});

let announced = false;
link.onStatusChange((status) => {
  if (!announced && status.state === "open") {
    announced = true;
    process.stdout.write("open\n");
  }
});
link.start();

await new Promise(() => {});
