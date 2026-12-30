import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LINK_CATALOG, limitFor } from "./catalog";
import { parseMessage } from "./messages";

type CatalogRow = {
  name: string;
  sender: string;
  seconds: number | "event";
  repeat: string;
};

function readSpecificationRows(): CatalogRow[] {
  const text = readFileSync(
    join(import.meta.dir, "../../../docs/specs/interfaces/link-messages.md"),
    "utf8",
  );
  const lines = text.split("\n");
  const rows: CatalogRow[] = [];
  let inCatalogTable = false;
  for (const line of lines) {
    if (line === "| Name | Sender | Seconds | Repeat | Data and purpose |") {
      inCatalogTable = true;
      continue;
    }
    if (!inCatalogTable) continue;
    if (!line.startsWith("|")) {
      inCatalogTable = false;
      continue;
    }
    if (line.startsWith("| ---")) continue;
    const cells = line
      .slice(1, -1)
      .split("|")
      .map((cell) => cell.trim());
    const nameCell = cells[0];
    const senderCell = cells[1];
    const secondsCell = cells[2];
    const repeatCell = cells[3];
    if (nameCell === undefined || senderCell === undefined) continue;
    if (secondsCell === undefined || repeatCell === undefined) continue;
    const name = nameCell.replace(/`/g, "");
    const sender = senderCell.toLowerCase();
    const repeat = repeatCell.toLowerCase();
    let seconds: number | "event";
    if (secondsCell === "Event") {
      seconds = "event";
    } else if (secondsCell === "30 or 60") {
      seconds = 30;
    } else {
      seconds = Number(secondsCell);
    }
    rows.push({ name, sender, seconds, repeat });
  }
  return rows;
}

const ADDITIONS: CatalogRow[] = [
  // addition to the specification (M2-S9-T08)
  { name: "ownership", sender: "supervisor", seconds: "event", repeat: "state" },
];

describe("the link catalog", () => {
  test("LNK-1 LNK-4: the catalog has each row of the specification", () => {
    const expected = [...readSpecificationRows(), ...ADDITIONS];
    const actual: CatalogRow[] = Object.entries(LINK_CATALOG).map(([name, entry]) => ({
      name,
      sender: entry.sender,
      seconds: entry.seconds,
      repeat: entry.repeat,
    }));
    expect(expected.length).toBeGreaterThan(80);
    expect([...actual].sort((a, b) => a.name.localeCompare(b.name))).toEqual(
      [...expected].sort((a, b) => a.name.localeCompare(b.name)),
    );
    expect(LINK_CATALOG["login.put"]?.roomSeconds).toBe(60);
    expect(limitFor("ping")).toBe(20000);
  });

  test("TRN-59: each message has the fields of table 3", () => {
    const examples = [
      '{"t":"req","id":7,"m":"ping","p":{}}',
      '{"t":"res","id":7,"ok":true,"r":"pong"}',
      '{"t":"res","id":7,"ok":false,"e":"bad port"}',
      '{"t":"evt","e":"terminals","d":[]}',
    ];
    for (const example of examples) {
      const result = parseMessage(JSON.parse(example));
      expect(result.kind).toBe("success");
      if (result.kind === "success") {
        expect(JSON.stringify(result.value)).toBe(example);
      }
    }

    const refused = [
      { t: "req", m: "ping", p: {} },
      { t: "res", id: 7, ok: 1, r: "pong" },
      { t: "res", id: 7, ok: true },
      { t: "res", id: 7, ok: false },
      { t: "x" },
    ];
    for (const value of refused) {
      const result = parseMessage(value);
      expect(result.kind).toBe("failure");
      if (result.kind === "failure") {
        expect(result.reason).toBe("bad_message");
        expect(result.message).toBe("the link message does not have the form of table 3");
      }
    }
  });
});
