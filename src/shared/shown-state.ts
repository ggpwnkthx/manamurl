import type { Known } from "./known";

export type StoredState = "creating" | "running" | "stopping" | "stopped" | "error" | "removing";

export type ShownStateInput = {
  stored: StoredState;
  adopted: boolean;
  main: Known<"running" | "stopped" | "absent">;
  mainReadAt: number | null;
  link: "open" | "down";
  linkCause: string | null;
  networkFault: { cause: string } | null;
};

export type ShownState = {
  state: StoredState | "unreachable";
  stored: StoredState;
  cause: string | null;
  lastAnswerAt: number | null;
  adopted: boolean;
  networkFault: { cause: string } | null;
};

export function shownState(input: ShownStateInput): ShownState {
  const common = {
    stored: input.stored,
    lastAnswerAt: input.mainReadAt,
    adopted: input.adopted,
    networkFault: input.networkFault,
  };
  if (!input.main.known) {
    return { ...common, state: "unreachable", cause: input.main.cause };
  }
  if (input.adopted) {
    return {
      ...common,
      state: input.main.value === "running" ? "running" : "stopped",
      cause: null,
    };
  }
  if (input.stored === "running" && input.main.value === "running" && input.link === "down") {
    return {
      ...common,
      state: "unreachable",
      cause: input.linkCause ?? "The link is down.",
    };
  }
  return { ...common, state: input.stored, cause: null };
}
