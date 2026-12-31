import { z } from "zod";
import { defineMethod } from "./method";

export const loginCode = defineMethod({
  name: "login.code",
  class: "read",
  params: z.object({}),
  result: z.object({ code: z.string() }),
  what: "The server made no sign-in code.",
});
