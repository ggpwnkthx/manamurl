export type AgentStartDecision =
  "already_started" | "first" | "resume_then_first" | "resume_then_lost_text";

export const LOST_CONVERSATION_TEXT =
  'Your conversation is lost. Read the history of your branch with "git log" to see your work. If the rest of the work is not clear, ask a question.';

export function decideAgentStart(input: {
  mark: "none" | "asked" | "started";
  storedInstance: string | undefined;
  instance: string;
  agentTerminal: boolean;
  promptTyped: boolean;
}): AgentStartDecision {
  if (input.agentTerminal) {
    return "already_started";
  }
  if (input.mark === "none") {
    return "first";
  }
  if (input.mark === "asked" && input.storedInstance === input.instance) {
    return input.promptTyped ? "resume_then_lost_text" : "first";
  }
  return input.promptTyped ? "resume_then_lost_text" : "resume_then_first";
}
