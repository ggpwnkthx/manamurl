import type {
  EngineOutput,
  EngineReply,
  FileReply,
  HostEngine,
  HostEngineFacts,
  HostEngineRefusal,
  InspectReply,
  ProgramReply,
  ProgramResult,
} from "../controller/containers/host-engine";
import type { EngineRefusal, ObjectKind } from "../controller/engine-results/classify";
import type { Outcome } from "../shared/outcome";

export type RecordedCall = {
  method: "read" | "change" | "run" | "inspect" | "readHostFile";
  args: string[];
  stdin?: string;
};

const DEFAULT_FACTS: HostEngineFacts = {
  engine: "podman",
  version: "5.7.0",
  architecture: "x86_64",
  seccomp: "yes",
  appArmor: "no",
};

export class RecordingEngine implements HostEngine {
  readonly facts: HostEngineFacts;
  readonly calls: RecordedCall[] = [];
  private readonly answer: (call: RecordedCall) => Outcome<unknown, string>;

  constructor(
    answer: (call: RecordedCall) => Outcome<unknown, string>,
    facts: HostEngineFacts = DEFAULT_FACTS,
  ) {
    this.answer = answer;
    this.facts = facts;
  }

  read(args: string[]): EngineReply {
    const entry: RecordedCall = { method: "read", args };
    this.calls.push(entry);
    return Promise.resolve(
      this.answer(entry) as unknown as Outcome<EngineOutput, HostEngineRefusal>,
    );
  }

  change(args: string[], stdin?: string): EngineReply {
    const entry: RecordedCall =
      stdin === undefined ? { method: "change", args } : { method: "change", args, stdin };
    this.calls.push(entry);
    return Promise.resolve(
      this.answer(entry) as unknown as Outcome<EngineOutput, HostEngineRefusal>,
    );
  }

  run(args: string[], stdin?: string): ProgramReply {
    const entry: RecordedCall =
      stdin === undefined ? { method: "run", args } : { method: "run", args, stdin };
    this.calls.push(entry);
    return Promise.resolve(this.answer(entry) as unknown as Outcome<ProgramResult, never>);
  }

  inspect(kind: ObjectKind, name: string): InspectReply {
    const entry: RecordedCall = { method: "inspect", args: [kind, name] };
    this.calls.push(entry);
    return Promise.resolve(
      this.answer(entry) as unknown as Outcome<
        { readonly found: true; readonly item: unknown } | { readonly found: false },
        EngineRefusal
      >,
    );
  }

  readHostFile(path: string): FileReply {
    const entry: RecordedCall = { method: "readHostFile", args: [path] };
    this.calls.push(entry);
    return Promise.resolve(this.answer(entry) as unknown as Outcome<string, never>);
  }
}

export function makeRecordingEngine(
  answer: (call: RecordedCall) => Outcome<unknown, string>,
  facts?: Partial<HostEngineFacts>,
): RecordingEngine & { calls: RecordedCall[] } {
  return new RecordingEngine(answer, { ...DEFAULT_FACTS, ...facts });
}
