function finishStream(stream: NodeJS.WritableStream): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (): void => {
      if (done) {
        return;
      }
      done = true;
      resolve();
    };
    stream.on("error", () => {
      finish();
    });
    stream.once("close", finish);
    stream.end(finish);
  });
}

export async function waitForOutput(
  stdout: NodeJS.WritableStream,
  stderr: NodeJS.WritableStream,
): Promise<void> {
  if (stdout === stderr) {
    await finishStream(stdout);
    return;
  }
  await Promise.all([finishStream(stdout), finishStream(stderr)]);
}
