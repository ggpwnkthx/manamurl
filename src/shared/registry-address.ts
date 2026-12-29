import { failure, type Outcome, success } from "./outcome";

export function parseRegistryAddress(
  text: string,
): Outcome<string, "address_not_valid" | "address_has_login"> {
  if (!URL.canParse(text)) {
    return failure("address_not_valid", "The address of the package registry is not valid.");
  }
  const url = new URL(text);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return failure("address_not_valid", "The address of the package registry is not valid.");
  }
  if (url.username !== "" || url.password !== "") {
    return failure(
      "address_has_login",
      "The address of the package registry has a user name or a password.",
    );
  }
  if (url.search !== "" || url.hash !== "" || text.includes("?") || text.includes("#")) {
    return failure("address_not_valid", "The address of the package registry is not valid.");
  }
  return success(url.href.replace(/\/+$/, ""));
}
