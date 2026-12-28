export const withoutIcuVariants = (moneyText: string) =>
  moneyText
    .replaceAll(/[\u00A0\u202F]/g, " ")
    .replaceAll("\uFFE5", "\u00A5")
    .replaceAll("\u2019", "'");

export const shownMoney = (input: HTMLInputElement) => withoutIcuVariants(input.value);
