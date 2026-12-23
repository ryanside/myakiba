import { CustomsFeesDemo } from "@/components/demos/customs-fees";
import { OrderCascadeDemo } from "@/components/demos/order-cascade";
import { OrderLifecycleDemo } from "@/components/demos/order-lifecycle";
import { BoothRow } from "@/components/homepage/booth-row";
import { PageWindow, Section } from "@/components/homepage/kit";

export function Orders() {
  return (
    <Section
      id="orders"
      title="Group items into orders with their fees."
      line="Keep items bought together with their shipping, taxes, duties and tariffs."
    >
      <PageWindow name="orders" />
      <BoothRow
        items={[
          {
            cube: "Orders",
            Demo: OrderCascadeDemo,
            title: "Update an order once",
            caption: "Its items get the same status, shop, dates and shipping method.",
          },
          {
            cube: "Search",
            Demo: OrderLifecycleDemo,
            title: "Follow a preorder from Ordered to Owned",
            caption: "Paid is separate from Ordered, Shipped and Owned.",
          },
          {
            cube: "Analytics",
            Demo: CustomsFeesDemo,
            title: "Add fees as they come in",
            caption: "Customs, shipping and taxes count toward what you’ve spent.",
          },
        ]}
      />
    </Section>
  );
}
