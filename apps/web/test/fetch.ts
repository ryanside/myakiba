import { afterEach, beforeEach } from "bun:test";

let fileFetch = globalThis.fetch;
beforeEach(() => {
  fileFetch = globalThis.fetch;
});
afterEach(() => {
  globalThis.fetch = fileFetch;
});

/** Answers every request from now on. An answer set in a test lasts until that test ends, and one set as the file loads lasts for the whole file. */
export function answerFetch(respond: (request: Request) => Response | Promise<Response>): void {
  globalThis.fetch = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => respond(new Request(input, init)),
    { preconnect: globalThis.fetch.preconnect },
  );
}
