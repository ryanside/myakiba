import { boardSortSchema } from "@myakiba/contracts/shared/board-sort";
import type { BoardSort } from "@myakiba/contracts/shared/board-sort";
import { readLocalStorage, useLocalStorage } from "@/hooks/use-local-storage";

const BOARD_SORT_KEY = "myakiba-board-sort";

export const useBoardSort = () =>
  useLocalStorage<BoardSort>(BOARD_SORT_KEY, "date", boardSortSchema);

export const readBoardSort = () =>
  readLocalStorage<BoardSort>(BOARD_SORT_KEY, "date", boardSortSchema);
