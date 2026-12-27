const PIECE_MS = 6;

let started = 0;

const nextTaskWithoutTimerDelay = () =>
  new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.addEventListener("message", () => {
      port1.close();
      resolve();
    });
    port1.start();
    port2.postMessage(null);
  });

export async function breathe(): Promise<void> {
  if (performance.now() - started < PIECE_MS) return;
  await nextTaskWithoutTimerDelay();
  started = performance.now();
}
