import { expect, test } from "bun:test";
import path from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { Glob } from "bun";
import type { ReactNode } from "react";
import { useRead } from "./client";
import type { RootedRead } from "./client";
import type { Family } from "./catalog";

type Shown = { readonly section: typeof anyInput; readonly note: string };
type AnyRead = RootedRead<Family, typeof anyInput, Shown, Error>;
type Exported = Readonly<Record<string, Readonly<Record<string, Partial<AnyRead> | null>>>>;

/** Stands in for any input: it has every property, and each of them has every property too. */
const anyInput: () => void = new Proxy(() => {}, { get: () => anyInput });

const isRead = (value: Partial<AnyRead> | null): value is AnyRead =>
  value?.options !== undefined && value.key !== undefined && value.family !== undefined;

async function everyRead(): Promise<Map<string, AnyRead>> {
  const reads = new Map<string, AnyRead>();
  const resources = path.join(import.meta.dir, "resources");
  for (const file of new Glob("*.ts").scanSync({ cwd: resources })) {
    if (file.endsWith(".test.ts")) continue;
    const exported: Exported = await import(path.join(resources, file));
    for (const [name, group] of Object.entries(exported))
      for (const [read, value] of Object.entries(group))
        if (isRead(value)) reads.set(`${name}.${read}`, value);
  }
  return reads;
}

function showNextInput(read: AnyRead) {
  const queryClient = new QueryClient();
  const at = (page: string): AnyRead => ({
    ...read,
    options: () =>
      Object.assign(read.options(anyInput), {
        queryKey: ["orders", page],
        queryFn: () => new Promise(() => {}),
      }),
  });
  const show = (page: string, note: string) =>
    queryClient.setQueryData<Shown>(["orders", page], { section: anyInput, note });
  show("first", "before the save");
  const { result, rerender } = renderHook(({ page }) => useRead(at(page), anyInput), {
    initialProps: { page: "first" },
    wrapper: ({ children }: { readonly children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
  rerender({ page: "next" });
  return {
    shown: () => result.current.data?.note,
    save: () => {
      act(() => {
        show("first", "after the save");
      });
      rerender({ page: "next" });
    },
  };
}

test("a list shown while the next one loads shows what is saved into it meanwhile", async () => {
  const reads = await everyRead();
  const keepsList: string[] = [];
  const old: string[] = [];
  for (const [name, read] of reads) {
    const screen = showNextInput(read);
    if (screen.shown() === undefined) continue;
    keepsList.push(name);
    screen.save();
    if (screen.shown() !== "after the save") old.push(name);
  }
  expect(reads.size).toBeGreaterThan(30);
  expect(keepsList).toContain("orders.ids");
  if (old.length > 0)
    throw new Error(
      `While the next filter loads, these reads show the copy they took when it changed, without what a save wrote since: ${old.join(", ")}. react-query keeps that copy for as long as placeholderData is the same function, so give the read keepPrevious instead.`,
    );
});
