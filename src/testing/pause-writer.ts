import type { StoreFaults } from "../controller/store/faults";

export function pauseWriter(faults: StoreFaults): {
  waiting(): Promise<void>;
  release(): void;
} {
  const buffer = new SharedArrayBuffer(8);
  const view = new Int32Array(buffer);
  view[0] = 1;
  faults.pause = buffer;

  function waiting(): Promise<void> {
    return new Promise<void>((resolve) => {
      const check = (): void => {
        if (Atomics.load(view, 1) === 1) {
          resolve();
          return;
        }
        setImmediate(check);
      };
      check();
    });
  }

  function release(): void {
    view[0] = 0;
    Atomics.notify(view, 0);
    delete faults.pause;
  }

  return { waiting, release };
}
