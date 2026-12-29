import { failure, type Outcome, success } from "./outcome";

export type KernelStatus = {
  capEff: string;
  capBnd: string;
  noNewPrivs: string;
  seccomp: string;
};

type KernelField = {
  label: "CapEff" | "CapBnd" | "NoNewPrivs" | "Seccomp";
  key: keyof KernelStatus;
};

const KERNEL_FIELDS: readonly KernelField[] = [
  { label: "CapEff", key: "capEff" },
  { label: "CapBnd", key: "capBnd" },
  { label: "NoNewPrivs", key: "noNewPrivs" },
  { label: "Seccomp", key: "seccomp" },
];

export function parseKernelStatus(text: string): Outcome<KernelStatus, "bad_status"> {
  const values = new Map<string, string[]>();
  for (const line of text.split("\n")) {
    const separator = line.indexOf(":");
    if (separator === -1) {
      continue;
    }
    const label = line.slice(0, separator).trim();
    if (!KERNEL_FIELDS.some((field) => field.label === label)) {
      continue;
    }
    const value = line.slice(separator + 1).trim();
    const entries = values.get(label);
    if (entries === undefined) {
      values.set(label, [value]);
    } else {
      entries.push(value);
    }
  }

  for (const field of KERNEL_FIELDS) {
    const entries = values.get(field.label);
    if (entries === undefined || entries.length === 0) {
      return failure("bad_status", `the kernel status has no ${field.label} line`);
    }
    if (entries.length > 1) {
      return failure("bad_status", `the kernel status has more than one ${field.label} line`);
    }
  }

  const readValue = (label: KernelField["label"]): string => {
    const entries = values.get(label);
    if (entries === undefined || entries[0] === undefined) {
      throw new Error(`missing kernel status field ${label}`);
    }
    return entries[0];
  };

  return success({
    capEff: readValue("CapEff"),
    capBnd: readValue("CapBnd"),
    noNewPrivs: readValue("NoNewPrivs"),
    seccomp: readValue("Seccomp"),
  });
}
