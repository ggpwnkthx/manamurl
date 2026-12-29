import { ABSENT, type Found, found } from "./outcome";

export function setupCommandStart(command: string): {
  argv: string[];
  directory: string;
  terminal: string;
} {
  return {
    argv: ["bash", "-c", command],
    directory: "/workspace",
    terminal: "setup",
  };
}

export function setupResultText(exitCode: number): Found<{ person: string; agent: string }> {
  if (exitCode === 0) {
    return ABSENT;
  }
  return found({
    person: `The setup command ended with exit code ${exitCode}. Its output is in the terminal "setup".`,
    agent: `The setup command of this project ended with exit code ${exitCode}. The preparation of the workspace is not complete. Read the terminal "setup".`,
  });
}
