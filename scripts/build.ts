export {};

const child = Bun.spawn(
  ["bun", "build", "--compile", "src/cli/main.ts", "--outfile", "dist/manamurl"],
  {
    stdout: "inherit",
    stderr: "inherit",
  },
);

process.exit(await child.exited);
