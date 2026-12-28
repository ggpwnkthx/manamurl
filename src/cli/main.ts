import { PRODUCT_VERSION } from "../shared/version";

const arguments_ = process.argv.slice(2);

if (arguments_.length === 1 && (arguments_[0] === "--version" || arguments_[0] === "-v")) {
  process.stdout.write(`${PRODUCT_VERSION}\n`);
} else {
  process.stderr.write("manamurl: unknown command\n");
  process.exit(2);
}
