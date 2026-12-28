import { expect } from "bun:test";
import { screen, waitFor } from "@testing-library/react";

export const waitUntilRemoved = (role: "menu" | "dialog") =>
  waitFor(() => expect(screen.queryByRole(role, { hidden: true })).toBeNull());
