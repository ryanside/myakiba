import { BoothRow } from "@/components/homepage/booth-row";
import { FramedScreen } from "@/components/homepage/framed-screen";
import { Section } from "@/components/homepage/kit";
import { useIsMobile } from "@/hooks/use-mobile";

/** The app's Orders page in its window. A phone leaves it out: the demos before it show the same thing
    at a size that can be read there. */
function OrdersWindow() {
  if (useIsMobile()) return null;
  return (
    <div className="home-window home-window-page mt-14 max-md:hidden">
      <FramedScreen name="orders" />
    </div>
  );
}

export function Orders() {
  return (
    <Section
      id="orders"
      title="Group items into orders with their fees."
      line="Keep items bought together with their shipping, taxes, duties and tariffs."
    >
      <BoothRow
        items={[
          {
            cube: "Orders",
            demo: "cascade",
            title: "Update an order once",
            caption: "Its items get the same status, shop, dates and shipping method.",
          },
          {
            cube: "Orders",
            demo: "lifecycle",
            title: "Move a preorder to Owned",
            caption: "Paid is separate from Ordered, Shipped and Owned.",
          },
          {
            cube: "Orders",
            demo: "fees",
            title: "Add fees as they come in",
            caption: "Customs, shipping and taxes count toward what you’ve spent.",
          },
        ]}
      />
      <OrdersWindow />
    </Section>
  );
}
