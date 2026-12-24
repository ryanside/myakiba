// The items every demo shows, each a real product under its own name, so one
// picture always carries one name and one price. The names are the makers'.

type Category = "Prepainted" | "Plushes" | "Books" | "Action/Dolls";

export interface DemoItem {
  readonly src: string;
  /** The same picture for places up to 80 by 103 px, made by scripts/small-items.ts. */
  readonly small: string;
  readonly title: string;
  readonly category: Category;
  readonly cents: number;
}

const item = (
  n: number,
  title: string,
  cents: number,
  category: Category = "Prepainted",
): DemoItem => ({
  src: `/example-item${n}.webp`,
  small: `/example-item${n}-small.webp`,
  title,
  category,
  cents,
});

export const SOEJIMA = item(1, "Shigenori Soejima Art Works 2004-2010", 2820, "Books");
export const MIKU_V3 = item(2, "Hatsune Miku V3 1/4", 28_900);
export const TETO = item(3, "Kasane Teto Plushie", 3450, "Plushes");
export const MIKU_SHAOHUA = item(4, "Hatsune Miku: Shaohua Ver. 1/7", 18_999);
export const KURISU = item(5, "Kurisu Makise: Reading Steiner 1/7", 24_900);
export const MADOKA = item(6, "Ultimate Madoka 1/8", 18_900);
export const SAYA = item(7, "Saya no Uta: Saya 1/7", 14_280);
export const MIKU_BIRTHDAY = item(8, "Hatsune Miku: Happy 16th Birthday Ver. 1/7", 21_400);
export const MIKU_MANEKI = item(9, "Hatsune Miku: Maneki Miku Ver. 1/7", 23_900);
export const MIKU_BLUE_ARCHIVE = item(10, "Hatsune Miku: Blue Archive Ver. 1/7", 19_200);
export const MIKU_WEDDING = item(11, "Hatsune Miku: Wedding Dress Ver. 1/7", 16_800);
export const MIKU_ORANGE = item(12, "Hatsune Miku: Orange Blossom Ver. 1/7", 14_800);
export const MIKU_RACING = item(13, "Nendoroid Racing Miku: 2023 Ver.", 6200, "Action/Dolls");
export const MIKU_MAGICAL = item(
  14,
  "Nendoroid Hatsune Miku: Magical Mirai 2013 Ver.",
  5400,
  "Action/Dolls",
);

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export const priceOf = ({ cents }: DemoItem): string => usd.format(cents / 100);
