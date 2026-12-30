import { failure, type Outcome, success } from "../outcome";
import { LINK_CATALOG } from "./catalog";

export type ProtocolRules = {
  version: number;
  methods: readonly string[];
  encodeRequest(method: string, params: unknown): unknown;
  decodeAnswer(method: string, value: unknown): unknown;
};

export type ProtocolSupport = {
  newest: ProtocolRules;
  previous: ProtocolRules | undefined;
};

// TRN-65
export const LINK_REFUSED_TEXT =
  "The supervisor of this workspace is too old or too new. Start the workspace again.";

export const PROTOCOL: ProtocolSupport = {
  newest: {
    version: 1,
    methods: Object.keys(LINK_CATALOG),
    encodeRequest: (_method, params) => params,
    decodeAnswer: (_method, value) => value,
  },
  previous: undefined,
};

export function selectProtocol(
  support: ProtocolSupport,
  version: unknown,
): Outcome<ProtocolRules, "unsupported_version"> {
  if (typeof version === "number" && Number.isInteger(version) && version >= 1) {
    if (version === support.newest.version) {
      return success(support.newest);
    }
    if (support.previous !== undefined && version === support.previous.version) {
      return success(support.previous);
    }
  }
  return failure("unsupported_version", LINK_REFUSED_TEXT);
}
