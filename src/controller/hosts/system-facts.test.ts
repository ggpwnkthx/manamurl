import { expect, test } from "bun:test";
import { TestClock } from "../../testing/test-clock";
import { parseSystemFacts, readSystemFacts } from "./system-facts";

const BASE_LINES = [
  "processor=x86_64",
  "processors=8",
  "memory_bytes=17179869184",
  "system=ubuntu 24.04",
  "podman_apparmor_profile=true",
  "max_user_namespaces=15000",
  "tun_device=666",
  "fuse_device=666",
  "kernel_seccomp=true",
  "apparmor_restricts_user_namespaces=0",
  "ends_processes_at_logout=no",
];

function replaceFact(text: string, name: string, value: string): string {
  return text
    .split("\n")
    .map((line) => (line.startsWith(`${name}=`) ? `${name}=${value}` : line))
    .join("\n");
}

function withoutFact(text: string, name: string): string {
  return text
    .split("\n")
    .filter((line) => !line.startsWith(`${name}=`))
    .join("\n");
}

test("HST-17: an error and an empty text give not known", () => {
  const base = `${BASE_LINES.join("\n")}\n`;
  const withEmpty = replaceFact(base, "max_user_namespaces", "");
  const text = withoutFact(withEmpty, "fuse_device");
  const facts = parseSystemFacts(text, 100);

  expect(facts.maxUserNamespaces).toEqual({
    known: false,
    cause: "the host did not give max_user_namespaces",
  });
  expect(facts.fuseDevice).toEqual({
    known: false,
    cause: "the host did not give fuse_device",
  });
  for (const fact of [
    facts.processor,
    facts.processors,
    facts.memoryBytes,
    facts.system,
    facts.podmanAppArmorProfile,
    facts.tunDevice,
    facts.kernelSeccomp,
    facts.endsProcessesAtLogout,
    facts.appArmorRestrictsUserNamespaces,
  ]) {
    expect(fact.known).toBe(true);
  }
});

test("HST-17: an absent device is a fact and an unreadable one is not", () => {
  const base = `${BASE_LINES.join("\n")}\n`;

  const absent = parseSystemFacts(replaceFact(base, "tun_device", "absent"), 100);
  expect(absent.tunDevice).toEqual({ known: true, value: "absent", at: 100 });

  const open = parseSystemFacts(replaceFact(base, "fuse_device", "666"), 100);
  expect(open.fuseDevice).toEqual({ known: true, value: "open", at: 100 });

  const closed = parseSystemFacts(replaceFact(base, "fuse_device", "600"), 100);
  expect(closed.fuseDevice).toEqual({ known: true, value: "closed", at: 100 });

  const empty = parseSystemFacts(replaceFact(base, "fuse_device", ""), 100);
  expect(empty.fuseDevice).toEqual({
    known: false,
    cause: "the host did not give fuse_device",
  });
});

test("HST-19: the read of the operating system ends after 25 seconds", async () => {
  const clock = new TestClock(0);
  let settled = false;
  const promise = readSystemFacts(
    { kind: "shell", prefix: ["sh", "-c", "exec sleep 1000", "sh"] },
    clock,
  ).then((result) => {
    settled = true;
    return result;
  });

  clock.advance(24999);
  await new Promise<void>((resolve) => setImmediate(resolve));
  expect(settled).toBe(false);

  clock.advance(1);
  const result = await promise;
  expect(result.kind).toBe("unknown");
  if (result.kind === "unknown") {
    expect(result.cause).toBe("timeout");
  }
});
