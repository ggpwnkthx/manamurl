import { expect, test } from "bun:test";
import { LINK_REFUSED_TEXT, PROTOCOL, selectProtocol } from "./protocol";

test("TRN-65: the refusal tells the person what to do", () => {
  for (const version of ["1", 0, 1.5, 2, undefined]) {
    const result = selectProtocol(PROTOCOL, version);
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("unsupported_version");
      expect(result.message).toContain("Start the workspace again");
      expect(result.message).toBe(LINK_REFUSED_TEXT);
    }
  }

  const accepted = selectProtocol(PROTOCOL, 1);
  expect(accepted).toEqual({ kind: "success", value: PROTOCOL.newest });
});
