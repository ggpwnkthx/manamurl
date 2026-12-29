import { Bug } from "../../shared/bug";
import type { ImageType } from "../../shared/image-type";
import type { Outcome } from "../../shared/outcome";
import { makeTar } from "../../shared/tar";
import type { EngineRefusal } from "../engine-results/classify";
import type { EngineAccess, EngineCall } from "../engine-results/engine";
import { ensureObject, type MadeObject } from "../engine-results/make-object";

export const BUILD_TIME_LIMIT_MS = 2700000; // IMG-25

export type ImageDefinition = {
  type: ImageType;
  files: readonly { path: string; mode: number; contents: Uint8Array }[];
  args: Readonly<Record<string, string>>;
  labels: Readonly<Record<string, string>>;
  network?: string;
};

export async function buildImage(
  engine: EngineAccess,
  name: string,
  definition: ImageDefinition,
  call: { signal?: AbortSignal; onOutput?: EngineCall["onOutput"] },
): Promise<Outcome<MadeObject, EngineRefusal | "not_ours">> {
  const secretName = /(token|secret|password|key)/i;
  for (const argumentName of Object.keys(definition.args)) {
    if (secretName.test(argumentName)) {
      throw new Bug(`the image argument name ${argumentName} looks like a secret`);
    }
  }
  for (const labelName of Object.keys(definition.labels)) {
    if (secretName.test(labelName)) {
      throw new Bug(`the image label name ${labelName} looks like a secret`);
    }
  }
  const args: string[] = ["build"];
  if (engine.kind === "docker") {
    args.push("--progress=plain");
  }
  args.push(
    "--tag",
    name,
    "--label",
    "manamurl.managed=1",
    "--label",
    `manamurl.image=${definition.type}`,
  );
  for (const [labelName, labelValue] of Object.entries(definition.labels)) {
    args.push("--label", `${labelName}=${labelValue}`);
  }
  for (const [argName, argValue] of Object.entries(definition.args)) {
    args.push("--build-arg", `${argName}=${argValue}`);
  }
  if (definition.network !== undefined) {
    args.push("--network", definition.network);
  }
  args.push("-");

  return await ensureObject(engine, {
    object: { kind: "image", name },
    args,
    stdin: makeTar(definition.files),
    timeLimitMs: BUILD_TIME_LIMIT_MS,
    ...(call.signal === undefined ? {} : { signal: call.signal }),
    ...(call.onOutput === undefined ? {} : { onOutput: call.onOutput }),
    isOurs: (data) => data.labels["manamurl.image"] === definition.type,
  });
}
