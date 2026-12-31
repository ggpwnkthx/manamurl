import { assertNever } from "../../shared/bug";
import type { IdSource } from "../../shared/id-source";
import {
  ABSENT,
  type Found,
  failure,
  found,
  type Outcome,
  success,
  unknown,
} from "../../shared/outcome";
import { type OwnershipRecord, ownershipSchema } from "../../shared/ownership";
import { runHelper } from "../containers/helper-container";
import type { HostEngine, ProgramResult } from "../containers/host-engine";
import { workspaceNames } from "../data-model/object-names";

export type OwnerPlace = {
  engine: HostEngine;
  ids: IdSource;
  helperImage: string;
  workspaceId: string;
  projectId: string;
};

const OWNER_DIRECTORY = "/manamurl/owner";

const READ_SCRIPT = `set -eu
if [ -e "/manamurl/owner/owner.json" ]; then
  cat "/manamurl/owner/owner.json"
else
  printf absent
fi`;

const WRITE_SCRIPT = String.raw`set -eu
dir="/manamurl/owner"
file="$dir/owner.json"
lock="$dir/lock"
IFS= read -r controllerId || exit 1
IFS= read -r controllerName || exit 1
IFS= read -r changedAt || exit 1
IFS= read -r expected || exit 1
escape() {
  printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' -e 's/\t/\\t/g' -e 's/\r/\\r/g'
}
exec 9>"$lock"
flock 9 || exit 1
if [ -e "$file" ]; then
  present=$(tr -d '\n' < "$file" | sed -n 's/.*"revision":\([0-9][0-9]*\).*/\1/p')
  [ -n "$present" ] || exit 1
  case "$expected" in
    absent) exit 3 ;;
  esac
  [ "$expected" = "$present" ] || exit 3
  revision=$((present + 1))
else
  [ "$expected" = "absent" ] || exit 3
  revision=1
fi
idJson=$(escape "$controllerId")
nameJson=$(escape "$controllerName")
tmp="$file.tmp.$$"
printf '{"version":1,"controllerId":"%s","controllerName":"%s","revision":%s,"changedAt":%s}\n' "$idJson" "$nameJson" "$revision" "$changedAt" > "$tmp"
sync -d "$tmp"
mv -f "$tmp" "$file"
exit 0`;

async function runScript(
  place: OwnerPlace,
  script: string,
  stdin?: string,
): Promise<Outcome<ProgramResult>> {
  const names = workspaceNames(place.workspaceId);
  const result = await runHelper(place.engine, place.ids, {
    image: place.helperImage,
    projectId: place.projectId,
    volumes: [{ name: names.ownerVolume, at: OWNER_DIRECTORY }],
    argv: ["sh", "-c", script],
    ...(stdin === undefined ? {} : { stdin }),
  });
  switch (result.kind) {
    case "success":
      return success(result.value);
    case "failure":
      return unknown("no_answer", result.message, result.externalText);
    case "unknown":
      return unknown(result.cause, result.message, result.externalText);
    default:
      return assertNever(result);
  }
}

export async function readOwnership(place: OwnerPlace): Promise<Outcome<Found<OwnershipRecord>>> {
  const names = workspaceNames(place.workspaceId);
  const inspected = await place.engine.inspect("volume", names.ownerVolume);
  switch (inspected.kind) {
    case "failure":
      return unknown("no_answer", inspected.message, inspected.externalText);
    case "unknown":
      return unknown(inspected.cause, inspected.message, inspected.externalText);
    case "success":
      if (!inspected.value.found) {
        return success(ABSENT);
      }
      break;
    default:
      return assertNever(inspected);
  }
  const ran = await runScript(place, READ_SCRIPT);
  switch (ran.kind) {
    case "failure":
      return unknown("no_answer", ran.message, ran.externalText);
    case "unknown":
      return ran;
    case "success": {
      const output = ran.value;
      if (output.exitCode !== 0) {
        return unknown("no_answer", "The ownership record could not be read.", output.stderr);
      }
      if (output.stdout === "absent") {
        return success(ABSENT);
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(output.stdout);
      } catch {
        return unknown("bad_answer", "ownership record");
      }
      const checked = ownershipSchema.safeParse(parsed);
      if (!checked.success) {
        return unknown("bad_answer", "ownership record");
      }
      return success(found(checked.data));
    }
    default:
      return assertNever(ran);
  }
}

export async function writeOwnership(
  place: OwnerPlace,
  owner: { controllerId: string; controllerName: string; changedAt: number },
  expected: number | "absent",
): Promise<Outcome<{ revision: number }, "changed">> {
  const expectedText = expected === "absent" ? "absent" : String(expected);
  const stdin = `${owner.controllerId}\n${owner.controllerName}\n${String(owner.changedAt)}\n${expectedText}\n`;
  const ran = await runScript(place, WRITE_SCRIPT, stdin);
  switch (ran.kind) {
    case "failure":
      return unknown("no_answer", ran.message, ran.externalText);
    case "unknown":
      return ran;
    case "success": {
      const output = ran.value;
      if (output.exitCode === 3) {
        return failure("changed", "The ownership record changed.");
      }
      if (output.exitCode !== 0) {
        return unknown("no_answer", "The ownership record could not be written.", output.stderr);
      }
      return success({ revision: expected === "absent" ? 1 : expected + 1 });
    }
    default:
      return assertNever(ran);
  }
}
