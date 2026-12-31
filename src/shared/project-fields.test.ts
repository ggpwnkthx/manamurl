import { expect, test } from "bun:test";
import { PROJECT_FIELDS, projectFields } from "./project-fields";
import { PROJECT_SETTINGS } from "./project-settings";

test("PRJ-9: each setting has one field", () => {
  const keys = Object.keys(PROJECT_FIELDS).sort();
  expect(keys).toEqual(PROJECT_SETTINGS.map((setting) => setting.key).sort());
  const paths = Object.values(PROJECT_FIELDS);
  expect(new Set(paths).size).toBe(paths.length);
});

test("PRJ-9: the fields have the stored values and the defaults", () => {
  const fields = projectFields({ mainBranch: "dev", pids: 512 });
  const defaults = fields.defaults as Record<string, unknown>;
  expect(fields.defaultBranch).toBe("dev");
  expect(defaults.limits).toEqual({ pids: 512 });
  expect(defaults.host).toBe("local");
  expect(defaults.egress).toEqual({ mode: "public", allow: [] });
  expect("setup" in fields).toBe(false);
});
