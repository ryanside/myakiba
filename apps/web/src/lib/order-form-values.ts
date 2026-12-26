import type { NewOrder, OrderDraft } from "@myakiba/contracts/orders/schema";
import type { Currency } from "@myakiba/contracts/shared/types";
import { acceptedMoneyToMinorUnits, moneyDraft } from "@/lib/money-input";

/** An Order's fees as the text a form edits. */
export const feeDrafts = (order: OrderDraft, currency: Currency) => ({
  shippingFee: moneyDraft(order.shippingFee, currency),
  taxes: moneyDraft(order.taxes, currency),
  duties: moneyDraft(order.duties, currency),
  tariffs: moneyDraft(order.tariffs, currency),
  miscFees: moneyDraft(order.miscFees, currency),
});

type FeeDrafts = ReturnType<typeof feeDrafts>;

/** Names each field, because the values of an Edit Order form hold a whole Order. */
export const orderOf = (value: Omit<NewOrder, keyof FeeDrafts> & FeeDrafts): NewOrder => ({
  title: value.title,
  shop: value.shop,
  orderDate: value.orderDate || null,
  releaseDate: value.releaseDate || null,
  paymentDate: value.paymentDate || null,
  shippingDate: value.shippingDate || null,
  collectionDate: value.collectionDate || null,
  status: value.status,
  paid: value.paid,
  shippingMethod: value.shippingMethod,
  shippingFee: acceptedMoneyToMinorUnits(value.shippingFee),
  taxes: acceptedMoneyToMinorUnits(value.taxes),
  duties: acceptedMoneyToMinorUnits(value.duties),
  tariffs: acceptedMoneyToMinorUnits(value.tariffs),
  miscFees: acceptedMoneyToMinorUnits(value.miscFees),
  notes: value.notes,
});
