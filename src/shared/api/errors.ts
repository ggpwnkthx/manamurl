import { z } from "zod";
import { ERROR_CODES, type ErrorCode } from "../errors/error-codes";

export type ApiError = {
  what: string;
  cause: string;
  next: string;
  code: ErrorCode;
  outcome: "failure" | "not known";
  request: string;
  external?: string;
  details?: Record<string, unknown>;
};

export const NEXT_STEP: Record<ErrorCode, string> = {
  "parameter-not-valid": "Correct the value and try again.",
  "json-not-valid": "Send one JSON object with the content type application/json.",
  "operation-id-absent": "Send the change again with an operation identifier.",
  "operation-id-expired": "Examine the clock of this machine and try again.",
  "template-field-empty": "Give each field of the template a value and try again.",
  "token-not-valid": 'Run "manamurl" to open the window with a new sign-in code.',
  "code-not-valid": 'Run "manamurl" to get a new sign-in code.',
  "origin-not-permitted": 'Run "manamurl" to open the window with its correct address.',
  "method-not-known": "Examine that the client and the server have the same version.",
  "verb-not-correct": "Send the call with POST.",
  "version-not-supported": "Install the same version of the client and the server.",
  "operation-id-reused": "Send the change again with a new operation identifier.",
  "revision-old": "Read the object again and repeat the change.",
  "effect-changed": "Read the new effect and confirm it again.",
  "loss-not-confirmed": "Read what is lost and confirm the loss, or save the work first.",
  "confirmation-necessary": "Read the effect and confirm the operation.",
  "name-in-use": "Use a different name.",
  "object-in-use": "Remove the objects that use it and try again.",
  "state-not-permitted":
    "Read the state of the object and use an operation that this state permits.",
  "not-owner": "Take over the workspace and try again.",
  "file-conflict": "Compare the two versions of the file and save again.",
  "harness-prompt-open": "Answer the question of the agent, or permit the input.",
  "port-in-use": "Use a different port, or end the program that uses it.",
  "branch-protected": "Use a different branch.",
  "commit-changed": "Read the newer commit and decide again.",
  "request-ended": "Read the present state. No answer is necessary.",
  "body-too-large": "Send less data in one call.",
  "rate-limit": "Wait for one minute and try again.",
  "object-not-known": "Read the list of the objects and use a name that it has.",
  "host-no-answer": "Examine the connection to the host and try again.",
  "host-refused": "Examine the login of the host with ssh and try again.",
  "engine-no-answer": "Start the engine service of the host and try again.",
  "engine-refused": "Read the text of the engine and correct the cause.",
  "seccomp-absent": "Use a host whose engine applies seccomp profiles.",
  "audit-failed": "Read the failed check and correct the settings of the engine.",
  "resource-limit": "Remove an object that you do not need, or raise the limit.",
  "image-failed": "Read the output of the build and try again.",
  "workspace-no-answer": "Wait for the link, or start the workspace again.",
  "supervisor-too-old": "Start the workspace again.",
  "function-not-available": "Start the workspace again to get the present supervisor.",
  "network-route-absent": "Start the workspace again.",
  "snapshot-failed": "Read the cause and try again. Do not remove the workspace before it.",
  "checkpoint-failed": "Read the cause and try again.",
  "file-not-readable": "Examine that the file exists and that you can read it.",
  "path-not-permitted": "Use a path in the permitted directory.",
  "git-failed": "Read the text of git and correct the cause.",
  "origin-no-answer": "Examine the network and the address of the origin, and try again.",
  "origin-refused": "Examine your access to the origin and try again.",
  "provider-no-answer": "Examine the network and try again.",
  "provider-refused": "Examine the login or the key of the provider and try again.",
  "login-absent": 'Sign in to the provider with "manamurl login" and try again.',
  "harness-not-available": "Examine the harness definition and its version.",
  "device-not-available": "Connect the device, or end the program that uses it.",
  "store-not-writable": "Examine the free space and the permissions of the Manamurl directory.",
  "file-not-writable": "Examine the free space and the permissions of the file.",
  "settings-not-valid": "Correct the settings file and try again.",
  "result-not-known": "Read the present state before you try again.",
  "not-available-in-demo": "Use Manamurl without the demo mode for this operation.",
  "internal-error": "Read the log for the cause.",
};

const codeValues = Object.keys(ERROR_CODES) as [ErrorCode, ...ErrorCode[]];

const baseApiErrorSchema = z.object({
  what: z.string(),
  cause: z.string(),
  next: z.string(),
  code: z.enum(codeValues),
  outcome: z.enum(["failure", "not known"]),
  request: z.string(),
  external: z.string().optional(),
  details: z.record(z.string(), z.unknown()).optional(),
});

export const apiErrorSchema: z.ZodType<ApiError> = baseApiErrorSchema.transform((value) => {
  const body: ApiError = {
    what: value.what,
    cause: value.cause,
    next: value.next,
    code: value.code,
    outcome: value.outcome,
    request: value.request,
  };
  if (value.external !== undefined) {
    body.external = value.external;
  }
  if (value.details !== undefined) {
    body.details = value.details;
  }
  return body;
});
