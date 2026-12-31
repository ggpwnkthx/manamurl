import type { CallContext, CallTarget } from "../../shared/api/method";
import { METHODS } from "../../shared/api/method";
import { assertNever, Bug } from "../../shared/bug";
import type { ErrorCode } from "../../shared/errors/error-codes";
import { type Found, failure, type Outcome } from "../../shared/outcome";
import type { Controller } from "../components/start-controller";
import { runChange } from "./changes";

export type Handler = {
  run(params: unknown, context: CallContext): Promise<Outcome<unknown, ErrorCode>>;
  examine?(params: unknown, context: CallContext): Promise<Outcome<Found<unknown>, ErrorCode>>;
};

function storeRefusalCode(reason: string): ErrorCode | undefined {
  switch (reason) {
    case "not_writable":
    case "locked":
    case "write_timeout":
      return "store-not-writable";
    default:
      return undefined;
  }
}

export function withCode<T>(
  outcome: Outcome<T>,
  codes: Record<string, ErrorCode>,
): Outcome<T, ErrorCode> {
  switch (outcome.kind) {
    case "success":
      return outcome;
    case "unknown":
      return outcome;
    case "failure": {
      const code = codes[outcome.reason] ?? storeRefusalCode(outcome.reason);
      if (code === undefined) {
        throw new Bug(`No error code for the reason ${outcome.reason}.`);
      }
      return failure(code, outcome.message, outcome.externalText);
    }
    default:
      return assertNever(outcome);
  }
}

export function createCallTarget(
  controller: Controller,
  handlers: Map<string, Handler>,
): CallTarget {
  return {
    async call(
      method: string,
      params: unknown,
      context: CallContext,
    ): Promise<Outcome<unknown, ErrorCode>> {
      const handler = handlers.get(method);
      if (handler === undefined) {
        return failure("function-not-available", `The controller has no function for ${method}.`);
      }
      const definition = METHODS.get(method);
      if (definition?.class === "read") {
        return handler.run(params, context);
      }
      return runChange(controller, method, params, context, handler);
    },
  };
}
