import { afterEach, beforeEach } from "bun:test";

let fileFetch = globalThis.fetch;
beforeEach(() => {
  fileFetch = globalThis.fetch;
});
afterEach(() => {
  globalThis.fetch = fileFetch;
});

export function answerFetch(respond: (request: Request) => Response | Promise<Response>): void {
  globalThis.fetch = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => respond(new Request(input, init)),
    { preconnect: globalThis.fetch.preconnect },
  );
}
