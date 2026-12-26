import { expect } from "bun:test";

type App = { readonly handle: (request: Request) => Response | Promise<Response> };

/** Reads an API path as a user, and fails unless it answers 200. */
export async function readAs<T>(app: App, userId: string, path: string): Promise<T> {
  const response = await app.handle(
    new Request(`http://localhost/api${path}`, { headers: { "x-test-user": userId } }),
  );
  expect(response.status).toBe(200);
  return (await response.json()) as T;
}
