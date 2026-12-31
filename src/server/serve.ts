import type { Controller } from "../controller/components/start-controller";
import { controllerFiles } from "../controller/data-model/controller-files";
import { writeServerContact } from "../controller/data-model/server-contact";
import { createCallTarget } from "../controller/server-interface/call-target";
import { productHandlers } from "../controller/server-interface/state";
import { assertNever } from "../shared/bug";
import { failure, type Outcome, success } from "../shared/outcome";
import { type RunningServer, startServer } from "./server";
import { loadServerToken } from "./token";

export type ServeOptions = {
  address?: string;
  port?: number;
  encryptedRoute?: boolean;
};

export async function serveController(
  controller: Controller,
  options: ServeOptions,
): Promise<
  Outcome<RunningServer, "address-in-use" | "address-not-permitted" | "file-not-writable">
> {
  const path = controllerFiles(controller.directories).serverContact;
  const token = await loadServerToken(path, controller.ids);
  const started = await startServer({
    clock: controller.clock,
    ids: controller.ids,
    logger: controller.logger,
    token,
    target: createCallTarget(controller, productHandlers(controller)),
    ...(options.address === undefined ? {} : { address: options.address }),
    ...(options.port === undefined ? {} : { port: options.port }),
    ...(options.encryptedRoute === undefined ? {} : { encryptedRoute: options.encryptedRoute }),
  });
  switch (started.kind) {
    case "failure":
      return failure(started.reason, started.message);
    case "unknown":
      return failure("address-not-permitted", started.message);
    case "success":
      break;
    default:
      return assertNever(started);
  }
  const server = started.value;

  if (token.kind === "ready") {
    const written = await writeServerContact(path, {
      address: server.url,
      token: token.token,
    });
    switch (written.kind) {
      case "failure":
      case "unknown":
        await server.stop();
        return failure("file-not-writable", written.message);
      case "success":
        break;
      default:
        return assertNever(written);
    }
  }
  return success(server);
}
