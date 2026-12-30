import { assertNever } from "./bug";
import { failure, type Outcome, success } from "./outcome";

export type GateRules = { mode: "public" } | { mode: "allowlist"; allow: string[] };

export type AllowRule = { name: string; wildcard: boolean; port: number | undefined };

export function normalizeName(name: string): string {
  const lower = name.toLowerCase();
  return lower.endsWith(".") ? lower.slice(0, -1) : lower;
}

function parsePort(text: string): number | undefined {
  if (text.length === 0) {
    return undefined;
  }
  for (const char of text) {
    if (char < "0" || char > "9") {
      return undefined;
    }
  }
  const port = Number(text);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return undefined;
  }
  return port;
}

export function parseRule(text: string): Outcome<AllowRule, "bad_rule"> {
  const bad = failure("bad_rule", `${text} is not a rule`);
  for (const char of text) {
    if (char === " " || char === "\t" || char === "\n" || char === "\r") {
      return bad;
    }
  }

  const parts = text.split(":");
  if (parts.length > 2) {
    return bad;
  }
  const nameText = parts[0] ?? "";
  let port: number | undefined;
  if (parts.length === 2) {
    port = parsePort(parts[1] ?? "");
    if (port === undefined) {
      return bad;
    }
  }

  if (nameText.length === 0 || nameText === "*" || nameText.includes("*")) {
    let wildcard = false;
    let base = nameText;
    if (nameText.startsWith("*.")) {
      wildcard = true;
      base = nameText.slice(2);
    }
    if (!wildcard || base.length === 0 || base.includes("*")) {
      return bad;
    }
    const name = normalizeName(base);
    if (name.length === 0) {
      return bad;
    }
    return success({ name, wildcard, port });
  }

  const name = normalizeName(nameText);
  if (name.length === 0) {
    return bad;
  }
  return success({ name, wildcard: false, port });
}

function matchesRule(rule: AllowRule, name: string, port: number): boolean {
  if (rule.port === undefined) {
    if (port !== 80 && port !== 443) {
      return false;
    }
  } else if (port !== rule.port) {
    return false;
  }

  if (!rule.wildcard) {
    return name === rule.name;
  }
  const suffix = `.${rule.name}`;
  return name.length > suffix.length && name.endsWith(suffix);
}

export function permitsAllowlist(allow: string[], name: string, port: number): boolean {
  const normalized = normalizeName(name);
  for (const text of allow) {
    const result = parseRule(text);
    if (result.kind !== "success") {
      continue;
    }
    if (matchesRule(result.value, normalized, port)) {
      return true;
    }
  }
  return false;
}

function isPublicPort(port: number): boolean {
  if (!Number.isInteger(port)) {
    return false;
  }
  return port === 22 || port === 80 || port === 443 || (port >= 1024 && port <= 65535);
}

export function decideDestination(
  rules: GateRules,
  name: string,
  port: number,
): { permitted: true } | { permitted: false; reason: "port" | "no_rule" } {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return { permitted: false, reason: "port" };
  }
  switch (rules.mode) {
    case "public":
      if (isPublicPort(port)) {
        return { permitted: true };
      }
      return { permitted: false, reason: "port" };
    case "allowlist":
      if (permitsAllowlist(rules.allow, name, port)) {
        return { permitted: true };
      }
      return { permitted: false, reason: "no_rule" };
    default:
      return assertNever(rules);
  }
}
