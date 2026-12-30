import { openHostStream } from "../../../controller/transport/host-command";
import { WorkspaceLink } from "../../../controller/transport/workspace-link";
import { systemClock } from "../../../shared/clock";

const [program, main] = process.argv.slice(2);
if (program === undefined || main === undefined) {
  process.stderr.write("usage: link-child.ts <engine-program> <main-container>\n");
  process.exit(1);
}

const link = new WorkspaceLink({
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
