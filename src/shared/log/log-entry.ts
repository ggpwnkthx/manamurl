export type LogInput = {
  level: "error" | "warn" | "info" | "debug";
  event: string;
  message: string;
  request?: string;
  workspace?: string;
  host?: string;
  project?: string;
  result?: "success" | "failure" | "not known";
  code?: string;
  cause?: string;
};

export type LogEntry = LogInput & {
  time: string;
  component: "controller" | "server" | "supervisor" | "gate";
};

export function formatLogEntry(entry: LogEntry): string {
  const record: Record<string, string> = {
    time: entry.time,
    level: entry.level,
    component: entry.component,
    event: entry.event,
    message: entry.message,
  };
  if (entry.request !== undefined) {
    record.request = entry.request;
  }
  if (entry.workspace !== undefined) {
    record.workspace = entry.workspace;
  }
  if (entry.host !== undefined) {
    record.host = entry.host;
  }
  if (entry.project !== undefined) {
    record.project = entry.project;
  }
  if (entry.result !== undefined) {
    record.result = entry.result;
  }
  if (entry.code !== undefined) {
    record.code = entry.code;
  }
  if (entry.cause !== undefined) {
    record.cause = entry.cause;
  }
  return `${JSON.stringify(record)}\n`;
}
