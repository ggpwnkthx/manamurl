import { type Known, showKnown } from "./known";

export type HostViewLoad = {
  processorLoad: Known<number>;
  freeMemoryBytes: Known<number>;
  freeVolumeBytes: Known<number>;
  startsInProgress: number;
  failedStarts: number;
};

export type HostView = {
  id: string;
  name: string;
  state: string;
  cause?: string;
  hint?: string;
  lastGoodCheck?: number;
  engine: Known<string>;
  containerCount: Known<number>;
  load?: HostViewLoad;
  warnings: string[];
};

function loadLine(label: string, value: Known<number>, now: number): string {
  return `${label}: ${showKnown(value, (number) => {
    if (!value.known) {
      return String(number);
    }
    const seconds = Math.max(0, Math.floor((now - value.at) / 1000));
    return `${number} (read ${seconds} s ago)`;
  })}`;
}

function containerWarning(view: HostView): string {
  return `The containers on ${view.name} are ${showKnown(view.containerCount, String)}.`;
}

export function hostLines(view: HostView, now: number): string[] {
  const lines: string[] = [
    `state: ${view.state}`,
    `engine: ${showKnown(view.engine, (value) => value)}`,
    `containers: ${showKnown(view.containerCount, String)}`,
  ];
  if (view.state === "offline") {
    lines.push(
      view.lastGoodCheck === undefined
        ? "no good check yet"
        : `last good check: ${new Date(view.lastGoodCheck).toISOString()}`,
    );
  }
  if (view.state === "online" && !view.containerCount.known) {
    const warning = containerWarning(view);
    if (!view.warnings.includes(warning)) {
      view.warnings.push(warning);
    }
  }
  if (view.load !== undefined) {
    lines.push(loadLine("processor load", view.load.processorLoad, now));
    lines.push(loadLine("free memory", view.load.freeMemoryBytes, now));
    lines.push(loadLine("free space for volumes", view.load.freeVolumeBytes, now));
    lines.push(`starts in progress: ${view.load.startsInProgress}`);
    lines.push(`failed starts: ${view.load.failedStarts}`);
  }
  return lines;
}
