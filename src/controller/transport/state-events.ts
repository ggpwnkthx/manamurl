import type { StateEventData } from "../../shared/link/state-event";

export class StateEventReader {
  private hasBaseline = false;
  private instance = "";
  private revision = 0;

  baseline(instance: string, revision: number): void {
    this.hasBaseline = true;
    this.instance = instance;
    this.revision = revision;
  }

  read(data: StateEventData): "apply" | "ignore" | "gap" {
    if (!this.hasBaseline) {
      return "gap";
    }
    if (data.instance !== this.instance) {
      return "ignore";
    }
    if (data.revision <= this.revision) {
      return "ignore";
    }
    if (data.revision === this.revision + 1) {
      this.revision = data.revision;
      return "apply";
    }
    return "gap";
  }
}
