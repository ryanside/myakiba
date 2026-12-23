import { boardSortSchema } from "@myakiba/contracts/shared/board-sort";
import type { BoardSort } from "@myakiba/contracts/shared/board-sort";
import { readLocalStorage, useLocalStorage } from "@/hooks/use-local-storage";

const BOARD_SORT_KEY = "myakiba-board-sort";

/** The order of the cards on both Dashboard boards, kept in this browser. */
export const useBoardSort = () =>
  useLocalStorage<BoardSort>(BOARD_SORT_KEY, "date", boardSortSchema);

export const readBoardSort = () =>
  readLocalStorage<BoardSort>(BOARD_SORT_KEY, "date", boardSortSchema);
