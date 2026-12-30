import { z } from "zod";
import { assertNever, Bug } from "../../shared/bug";
import type { ForwardChannel, ForwardSocket, ForwardTable } from "../../shared/forward-channel";
import { failure, type Outcome, success } from "../../shared/outcome";
import { outsideText, stripControlCharacters } from "../../shared/outside-text";
import type { WorkspaceLink } from "./workspace-link";

export const FIRST_SUPERVISOR_CHANNEL = 2147483648; // TRN-43
const LAST_CHANNEL = 4294967295;
const MESSAGE_LIMIT = 64;
const NOT_PERMITTED_TEXT = "The channel is not permitted.";
const BAD_PARAMETERS_TEXT = "The parameters of device.open are not correct.";

const deviceOpenParametersSchema = z.object({
  channel: z.number().int(),
  port: z.number().int().min(1).max(65535),
});

export type DeviceOpener = (port: number) => Promise<Outcome<ForwardSocket, "no_device">>;

const nextChannels = new WeakMap<WorkspaceLink, number>();

function takeNextChannel(link: WorkspaceLink): number {
  const channel = nextChannels.get(link) ?? 1;
  nextChannels.set(link, channel + 1);
  return channel;
}

export async function openForward(
  link: WorkspaceLink,
  port: number,
  socket: ForwardSocket,
): Promise<Outcome<ForwardChannel, "refused">> {
  const channel = takeNextChannel(link);
  const reserved = link.forwards.reserve(channel);
  if (reserved.kind !== "success") {
    throw new Bug(`the new channel ${channel} could not be reserved`);
  }
  const forwardChannel = link.forwards.open(channel, socket);
  const answer = await link.request("tcp.open", { channel, port });
  switch (answer.kind) {
    case "success":
      return success(forwardChannel);
    case "failure": {
      link.forwards.release(channel);
      const shown = stripControlCharacters(outsideText(answer.message, "service")).slice(
        0,
        MESSAGE_LIMIT,
      );
      return failure("refused", shown);
    }
    case "unknown":
      forwardChannel.socketBroke();
      return answer;
    default:
      return assertNever(answer);
  }
}

export async function handleDeviceOpen(
  table: ForwardTable,
  opener: DeviceOpener,
  params: unknown,
): Promise<Outcome<{ channel: number }, "bad_parameters" | "in_use" | "no_device">> {
  const parsed = deviceOpenParametersSchema.safeParse(params);
  if (!parsed.success) {
    return failure("bad_parameters", BAD_PARAMETERS_TEXT);
  }
  const { channel, port } = parsed.data;
  if (channel < FIRST_SUPERVISOR_CHANNEL || channel > LAST_CHANNEL) {
    return failure("bad_parameters", NOT_PERMITTED_TEXT);
  }
  const reserved = table.reserve(channel);
  if (reserved.kind === "failure") {
    return failure("in_use", reserved.message);
  }
  if (reserved.kind !== "success") {
    return reserved;
  }
  const opened = await opener(port);
  switch (opened.kind) {
    case "success": {
      table.open(channel, opened.value);
      return success({ channel });
    }
    case "failure":
      table.release(channel);
      return opened;
    case "unknown":
      table.release(channel);
      return opened;
    default:
      return assertNever(opened);
  }
}
