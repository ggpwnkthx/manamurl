export function choose(value: number): string {
  let result = "";
  switch (value) {
    case 1:
      result = "one";
    case 2:
      result = "two";
      break;
  }
  return result;
}
