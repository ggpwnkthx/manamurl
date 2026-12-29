import type { Known } from "./known";

export type MoveView = {
  workspace: string;
  processes: Known<{ name: string; terminal?: string }[]>;
};

export function moveQuestion(view: MoveView): string[] {
  const last = `Move ${view.workspace} to the current image?`;
  if (!view.processes.known) {
    return [
      `processes: not known: ${view.processes.cause}`,
      `A move ends all processes of ${view.workspace}.`,
      last,
    ];
  }
  if (view.processes.value.length === 0) {
    return [`A move of ${view.workspace} ends no process.`, last];
  }
  const lines = [`A move of ${view.workspace} ends these processes:`];
  for (const process of view.processes.value) {
    if (process.terminal === undefined) {
      lines.push(`- ${process.name}`);
    } else {
      lines.push(`- ${process.name} (terminal ${process.terminal})`);
    }
  }
  lines.push(last);
  return lines;
}

export function olderImageLine(workspace: string): string {
  return `${workspace} uses an older image. Run "manamurl restart ${workspace}" to move it.`;
}
