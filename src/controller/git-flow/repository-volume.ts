import { assertNever } from "../../shared/bug";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import type { ContainerSpec } from "../containers/container-spec";
import { createContainer, startContainer } from "../containers/create-container";
import { ensureVolume } from "../containers/volumes";
import { controllerFiles } from "../data-model/controller-files";
import { repositoryLabels } from "../data-model/object-labels";
import { repositoryVolumeName } from "../data-model/object-names";
import type { LifecycleDeps, LifecycleHost } from "../lifecycle/start";
import { enginePush, REPOSITORY_REFERENCES } from "./engine-push";

const pending = new Map<string, Promise<void>>();

async function runInHelper(
  deps: LifecycleDeps,
  input: { projectId: string; host: LifecycleHost; helperImage: string },
  name: string,
): Promise<Outcome<true, string>> {
  const volume = await ensureVolume(
    input.host.engine,
    repositoryVolumeName(input.projectId),
    repositoryLabels(input.projectId),
  );
  switch (volume.kind) {
    case "success":
      break;
    case "failure":
      return failure(volume.reason, volume.message, volume.externalText);
    case "unknown":
      return unknown(volume.cause, volume.message, volume.externalText);
    default:
      return assertNever(volume);
  }
  const spec: ContainerSpec = {
    name,
    role: "helper",
    image: input.helperImage,
    // As process 1, sleep ignores SIGTERM, so `rm --force` waits the engine limit on each start.
    // The shell traps TERM and INT; `rm --force` has no `--time` because Docker's rm has none.
    command: ["sh", "-c", "trap 'exit 0' TERM INT; sleep infinity & wait"],
    network: { kind: "none" },
    volumes: [
      {
        name: repositoryVolumeName(input.projectId),
        at: "/manamurl/repo",
        readOnly: false,
      },
    ],
    tmpfs: [{ at: "/tmp" }],
    limits: { processes: 256 },
    labels: { ...repositoryLabels(input.projectId), "manamurl.role": "helper" },
    env: {},
  };
  try {
    const created = await createContainer(input.host.engine, spec);
    switch (created.kind) {
      case "success":
        break;
      case "failure":
        return failure(created.reason, created.message, created.externalText);
      case "unknown":
        return unknown(created.cause, created.message, created.externalText);
      default:
        return assertNever(created);
    }
    const started = await startContainer(input.host.engine, name);
    switch (started.kind) {
      case "success":
        break;
      case "failure":
        return failure(started.reason, started.message, started.externalText);
      case "unknown":
        return unknown(started.cause, started.message, started.externalText);
      default:
        return assertNever(started);
    }
    const commands: readonly (readonly string[])[] = [
      ["git", "init", "--bare", "--quiet", "/manamurl/repo"],
      ["git", "-C", "/manamurl/repo", "config", "gc.auto", "0"],
      ["git", "-C", "/manamurl/repo", "config", "receive.autogc", "false"],
    ];
    for (const command of commands) {
      const ran = await input.host.engine.run(["exec", name, ...command]);
      switch (ran.kind) {
        case "success":
          if (ran.value.exitCode !== 0) {
            return failure("git_failed", "The repository volume is not ready.", ran.value.stderr);
          }
          break;
        case "failure":
          return failure(ran.reason, ran.message, ran.externalText);
        case "unknown":
          return unknown(ran.cause, ran.message, ran.externalText);
        default:
          return assertNever(ran);
      }
    }
    const mirror = controllerFiles(deps.dirs).mirror(input.projectId);
    const pushed = await enginePush(input.host.access, {
      mirror,
      container: name,
      directory: "/manamurl/repo",
      references: REPOSITORY_REFERENCES,
      prune: true,
    });
    switch (pushed.kind) {
      case "success":
        return success(true);
      case "failure":
        return failure(pushed.reason, pushed.message, pushed.externalText);
      case "unknown":
        return unknown(pushed.cause, pushed.message, pushed.externalText);
      default:
        return assertNever(pushed);
    }
  } finally {
    const removed = await input.host.engine.change(["rm", "--force", name]);
    switch (removed.kind) {
      case "success":
        break;
      case "failure":
      case "unknown":
        deps.logger.log({
          level: "warn",
          event: "repository.helper_remove_failed",
          message: removed.message,
          code: "helper-remove-failed",
          cause: removed.message,
        });
        break;
      default:
        assertNever(removed);
    }
  }
}

export async function updateRepositoryVolume(
  deps: LifecycleDeps,
  input: { projectId: string; host: LifecycleHost; helperImage: string },
): Promise<Outcome<true, string>> {
  const key = `${input.host.host.id} ${input.projectId}`;
  const previous = pending.get(key) ?? Promise.resolve();
  let release: () => void = () => {};
  const done = new Promise<void>((resolve) => {
    release = resolve;
  });
  const update = (async (): Promise<Outcome<true, string>> => {
    await previous;
    try {
      const name = `manamurl-helper-${deps.ids.randomId(10)}`;
      return await runInHelper(deps, input, name);
    } finally {
      release();
    }
  })();
  pending.set(key, done);
  void done.then(() => {
    if (pending.get(key) === done) {
      pending.delete(key);
    }
  });
  return await update;
}
