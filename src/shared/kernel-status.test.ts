import { expect, test } from "bun:test";
import { parseKernelStatus } from "./kernel-status";

const RECORDED_STATUS = `Name:   manamurl
Umask:  0022
State:  S (sleeping)
Tgid:   42
CapInh: 0000000000000000
CapPrm: 0000000000000000
CapEff: 0000000000000000
CapBnd: 0000000000000000
CapAmb: 0000000000000000
NoNewPrivs:     1
Seccomp:        2
Seccomp_filters:        1
`;

const FIELD_LINES = ["CapEff:", "CapBnd:", "NoNewPrivs:", "Seccomp:"] as const;

function withoutLine(text: string, field: (typeof FIELD_LINES)[number]): string {
  return text
    .split("\n")
    .filter((line) => !line.startsWith(field))
    .join("\n");
}

function withLineTwice(text: string, field: (typeof FIELD_LINES)[number]): string {
  const lines = text.split("\n");
  const index = lines.findIndex((line) => line.startsWith(field));
  const line = lines[index];
  if (line === undefined) {
    throw new Error(`the recorded status has no line ${field}`);
  }
  lines.splice(index + 1, 0, line);
  return lines.join("\n");
}

test("ISO-35: the status text of the kernel gives the four fields", () => {
  const parsed = parseKernelStatus(RECORDED_STATUS);
  expect(parsed.kind).toBe("success");
  if (parsed.kind === "success") {
    expect(parsed.value).toEqual({
      capEff: "0000000000000000",
      capBnd: "0000000000000000",
      noNewPrivs: "1",
      seccomp: "2",
    });
  }

  for (const field of FIELD_LINES) {
    const absent = parseKernelStatus(withoutLine(RECORDED_STATUS, field));
    expect(absent.kind).toBe("failure");
    if (absent.kind === "failure") {
      expect(absent.reason).toBe("bad_status");
      expect(absent.message).toBe(`the kernel status has no ${field.slice(0, -1)} line`);
    }
  }

  for (const field of FIELD_LINES) {
    const repeated = parseKernelStatus(withLineTwice(RECORDED_STATUS, field));
    expect(repeated.kind).toBe("failure");
    if (repeated.kind === "failure") {
      expect(repeated.reason).toBe("bad_status");
      expect(repeated.message).toBe(
        `the kernel status has more than one ${field.slice(0, -1)} line`,
      );
    }
  }

  const empty = parseKernelStatus("");
  expect(empty.kind).toBe("failure");
  if (empty.kind === "failure") {
    expect(empty.reason).toBe("bad_status");
  }
});
