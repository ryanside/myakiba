/** How long one piece of work may hold the page up. */
const PIECE_MS = 6;

let started = 0;

/** Lets the page answer the reader between two pieces of work, once they have taken long enough. */
export async function breathe(): Promise<void> {
  if (performance.now() - started < PIECE_MS) return;
  await new Promise<void>((resolve) => {
    // A timer would wait 4 ms each time.
    const { port1, port2 } = new MessageChannel();
    port1.addEventListener("message", () => {
      port1.close();
      resolve();
    });
    port1.start();
    port2.postMessage(null);
  });
  started = performance.now();
}
