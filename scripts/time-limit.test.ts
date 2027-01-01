import { test } from "bun:test";

test("a tooling test may take longer than the 5 s Bun allows by default", () => Bun.sleep(5100));
