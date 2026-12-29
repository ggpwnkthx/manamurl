import { expect, test } from "bun:test";
import { parseRegistryAddress } from "./registry-address";

test("IMG-7: an address with a user name or a password is refused", () => {
  const withPassword = parseRegistryAddress("https://a:b@registry.example");
  expect(withPassword.kind).toBe("failure");
  if (withPassword.kind === "failure") {
    expect(withPassword.reason).toBe("address_has_login");
    expect(withPassword.message).not.toContain("a:b");
  }

  const withToken = parseRegistryAddress("https://token@registry.example");
  expect(withToken.kind).toBe("failure");
  if (withToken.kind === "failure") {
    expect(withToken.reason).toBe("address_has_login");
    expect(withToken.message).not.toContain("token@");
  }

  for (const text of ["ftp://x", "x", "https://r.example/?a=1"]) {
    const result = parseRegistryAddress(text);
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("address_not_valid");
    }
  }

  const withoutTrailingSlash = parseRegistryAddress("https://registry.example/npm/");
  expect(withoutTrailingSlash).toEqual({
    kind: "success",
    value: "https://registry.example/npm",
  });
});
