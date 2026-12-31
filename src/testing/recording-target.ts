import type { CallContext, CallTarget } from "../shared/api/method";
import type { ErrorCode } from "../shared/errors/error-codes";
import { type Outcome, success } from "../shared/outcome";

export class RecordingTarget implements CallTarget {
  readonly calls: { method: string; params: unknown; context: CallContext }[] = [];
  readonly answers = new Map<string, (params: unknown) => Promise<Outcome<unknown, ErrorCode>>>();

  async call(
    method: string,
    params: unknown,
    context: CallContext,
  ): Promise<Outcome<unknown, ErrorCode>> {
    this.calls.push({ method, params, context });
    const answer = this.answers.get(method);
    if (answer === undefined) {
      return success(null);
    }
    return answer(params);
  }
}
