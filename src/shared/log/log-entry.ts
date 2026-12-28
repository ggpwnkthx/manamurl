export type LogSubject = {
  kind: "prompt" | "message" | "terminal" | "file";
  bytes: number;
  id?: string;
};

// `message` is a fixed sentence of the caller with names and numbers, and the text of an external
// program goes only into `cause`.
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
  about?: LogSubject;
};

export type LogEntry = LogInput & {
  time: string;
  component: "controller" | "server" | "supervisor" | "gate";
};

export function formatLogEntry(entry: LogEntry): string {
  const record: Record<string, unknown> = {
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
  if (entry.about !== undefined) {
    const about: Record<string, string | number> = {
      kind: entry.about.kind,
      bytes: entry.about.bytes,
    };
    if (entry.about.id !== undefined) {
      about.id = entry.about.id;
    }
    record.about = about;
  }
  return `${JSON.stringify(record)}\n`;
}
