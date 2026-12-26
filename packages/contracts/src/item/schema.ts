import type { ReleaseDate } from "../shared/release-date";

export type ItemRelease = {
  id: string;
  itemId: string;
  date: ReleaseDate;
  type: string | null;
  price: number | null;
  priceCurrency: string | null;
  barcode: string | null;
};
export type ItemReleasesResponse = { releases: ItemRelease[] };
