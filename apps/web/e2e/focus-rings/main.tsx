import "@/fonts/fonts.css";
import "./focus-rings.css";
import type { CollectionItemFormValues } from "@myakiba/contracts/collection/types";
import type { Order } from "@myakiba/contracts/orders/types";
import type { Currency } from "@myakiba/contracts/shared/types";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  Link,
  RouterProvider,
} from "@tanstack/react-router";
import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
import type { ColumnDef } from "@tanstack/react-table";
import Cancel01Icon from "@hugeicons/core-free-icons/Cancel01Icon";
import { HugeiconsIcon } from "@hugeicons/react";
import { Result } from "better-result";
import { MotionGlobalConfig } from "motion/react";
import { useState } from "react";
import ReactDOM from "react-dom/client";
import { InlineCountCell } from "@/components/cells/inline-count-cell";
import { InlineCurrencyCell } from "@/components/cells/inline-currency-cell";
import { InlineReleaseCell } from "@/components/cells/inline-release-cell";
import { InlineTextCell } from "@/components/cells/inline-text-cell";
import { PopoverDatePickerCell } from "@/components/cells/popover-date-picker-cell";
import { PopoverMultiInputCell } from "@/components/cells/popover-multi-input-cell";
import { PopoverRatingCell } from "@/components/cells/popover-rating-cell";
import { PopoverReleaseDateCell } from "@/components/cells/popover-release-date-cell";
import { SelectCell } from "@/components/cells/select-cell";
import CollectionItemForm from "@/components/collection/collection-item-form";
import { ListFormDialog } from "@/components/lists/list-form-dialog";
import { OrderForm } from "@/components/orders/order-form";
import {
  DataGrid,
  DataGridContainer,
  NUMERIC_COLUMN_META,
} from "@/components/reui/data-grid/data-grid";
import { DataGridColumnHeader } from "@/components/reui/data-grid/data-grid-column-header";
import { DataGridTable } from "@/components/reui/data-grid/data-grid-table";
import {
  ActionBar,
  ActionBarClose,
  ActionBarGroup,
  ActionBarItem,
  ActionBarSelection,
  ActionBarSeparator,
} from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { FormSection } from "@/components/ui/form-section";
import { Input } from "@/components/ui/input";
import { KPICard, KPIGroup } from "@/components/ui/kpi-card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { createQueryClient } from "@/data/client";

MotionGlobalConfig.skipAnimations = true;
document.documentElement.classList.add("dark");

Object.defineProperty(window, "fetch", {
  value: async () => Response.json({ message: "Not in this harness" }, { status: 404 }),
});

const saved = async () => Result.ok();
const STATUSES = ["Owned", "Ordered", "Shipped"] as const;

const WIDEST_DATE = "2026-05-30";
const DATES = {
  orderDate: WIDEST_DATE,
  paymentDate: WIDEST_DATE,
  shippingDate: WIDEST_DATE,
  collectionDate: WIDEST_DATE,
};

const ORDER: Order = {
  ...DATES,
  orderId: "order0000001",
  title: "Alpha Order",
  shop: "Solaris",
  releaseDate: { start: WIDEST_DATE, precision: "day" },
  shippingMethod: "EMS",
  status: "Shipped",
  paid: false,
  total: 17_000,
  shippingFee: 0,
  taxes: 0,
  duties: 0,
  tariffs: 0,
  miscFees: 0,
  notes: "",
  itemCount: 2,
  images: [],
  createdAt: "2026-03-01T00:00:00.000Z",
  updatedAt: "2026-03-01T00:00:00.000Z",
};

const ITEM: CollectionItemFormValues = {
  ...DATES,
  id: "collection01",
  orderId: "order0000001",
  itemId: "item0000001",
  itemExternalId: 1006,
  itemTitle: "Hatsune Miku 1/7",
  itemImage: null,
  status: "Owned",
  count: 1,
  score: "7.5",
  price: 17_000,
  shop: "Solaris",
  condition: "New",
  shippingMethod: "EMS",
  tags: [],
  notes: "",
  releaseId: "release00001",
  releaseDate: { start: WIDEST_DATE, precision: "day" },
  releasePrice: 1_700_000,
  releaseType: "Standard",
  releaseCurrency: "JPY",
};

type Row = { readonly id: string; readonly shop: string };

const COLUMNS: ColumnDef<Row>[] = [
  {
    id: "status",
    header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
    cell: () => <SelectCell label="Status" value="Owned" options={STATUSES} onSubmit={saved} />,
    size: 140,
    meta: { headerTitle: "Status" },
  },
  {
    id: "shop",
    accessorKey: "shop",
    header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
    cell: ({ row }) => <InlineTextCell label="Shop" value={row.original.shop} onSubmit={saved} />,
    size: 168,
    meta: { headerTitle: "Shop" },
  },
  {
    id: "price",
    accessorFn: () => 17_000,
    header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
    cell: () => (
      <InlineCurrencyCell
        label="Price"
        value={17_000}
        currency="USD"
        locale="en-US"
        onSubmit={saved}
      />
    ),
    size: 120,
    meta: { ...NUMERIC_COLUMN_META, headerTitle: "Price" },
  },
  {
    id: "count",
    header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
    cell: () => <InlineCountCell label="Count" value={1} onSubmit={saved} />,
    size: 88,
    meta: { ...NUMERIC_COLUMN_META, headerTitle: "Count" },
  },
  {
    id: "fees",
    header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
    cell: () => (
      <PopoverMultiInputCell
        inputs={[{ title: "Shipping", value: 1200, name: "shippingFee" }]}
        totalAmount={1200}
        currency="USD"
        locale="en-US"
        onSubmit={saved}
      />
    ),
    size: 110,
    meta: { ...NUMERIC_COLUMN_META, headerTitle: "Fees" },
  },
  {
    id: "score",
    header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
    cell: () => <PopoverRatingCell value="7.5" onSubmit={saved} />,
    size: 88,
    meta: { headerTitle: "Score" },
  },
  {
    id: "ordered",
    header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
    cell: () => <PopoverDatePickerCell value="2026-03-14" onSubmit={saved} />,
    size: 130,
    meta: { headerTitle: "Ordered" },
  },
  {
    id: "release",
    header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
    cell: () => (
      <InlineReleaseCell
        releaseId={null}
        itemId="item0000001"
        releaseDate={null}
        currency={"USD" satisfies Currency}
        onSubmit={saved}
      />
    ),
    size: 150,
    meta: { headerTitle: "Release" },
  },
  {
    id: "releaseDate",
    header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
    cell: () => (
      <PopoverReleaseDateCell
        dateFormat="MM/DD/YYYY"
        value={null}
        orderId="order0000001"
        onSubmit={saved}
      />
    ),
    size: 140,
    meta: { headerTitle: "Release date" },
  },
  {
    id: "scale",
    accessorFn: () => "1/7",
    header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
    cell: ({ getValue }) => getValue(),
    size: 90,
    meta: { headerTitle: "Scale" },
  },
];

const ROWS: Row[] = [
  { id: "row1", shop: "Solaris" },
  { id: "row2", shop: "A shop name far longer than its column is wide" },
];

function Grid({ dense }: { readonly dense: boolean }) {
  const table = useReactTable({
    columns: COLUMNS,
    data: ROWS,
    getRowId: (row) => row.id,
    getCoreRowModel: getCoreRowModel(),
    columnResizeMode: "onChange",
  });
  return (
    <DataGrid
      table={table}
      recordCount={ROWS.length}
      tableLayout={{ dense, columnsResizable: true }}
    >
      <DataGridContainer>
        <DataGridTable />
      </DataGridContainer>
    </DataGrid>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

function Selection() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Select both
      </Button>
      <ActionBar open={open} onOpenChange={setOpen}>
        <ActionBarSelection>2 selected</ActionBarSelection>
        <ActionBarSeparator />
        <ActionBarGroup>
          <ActionBarItem>Delete</ActionBarItem>
        </ActionBarGroup>
        <ActionBarSeparator />
        <ActionBarClose aria-label="Clear selection">
          <HugeiconsIcon icon={Cancel01Icon} />
        </ActionBarClose>
      </ActionBar>
    </>
  );
}

function Page() {
  return (
    <main className="flex w-full flex-col gap-10 px-4 py-10">
      <div className="max-h-48 max-w-lg overflow-y-auto px-2">
        <FormSection title="Basics" className="p-2">
          <div className="grid grid-cols-2 gap-3">
            <Field id="price" label="Price">
              <Input id="price" defaultValue="$170.00" />
            </Field>
            <Field id="count" label="Count">
              <Input id="count" type="number" defaultValue={1} />
            </Field>
          </div>
          <Field id="shop" label="Shop">
            <Input id="shop" defaultValue="Solaris" />
          </Field>
          <Field id="status" label="Status">
            <Select defaultValue="Owned">
              <SelectTrigger id="status" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUSES.map((status) => (
                  <SelectItem key={status} value={status}>
                    {status}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id="orderDate" label="Order Date">
            <DatePicker id="orderDate" value="2026-09-28" />
          </Field>
          <Field id="notes" label="Notes">
            <Textarea id="notes" />
          </Field>
        </FormSection>
      </div>
      <Grid dense={false} />
      <Grid dense={true} />
      <div role="tabpanel" aria-label="Overview" tabIndex={0} className="min-h-[150vh]">
        <KPIGroup>
          <KPICard
            title="Total Items"
            value={4}
            opens={{ page: "Collection", link: <Link to="/" /> }}
          />
        </KPIGroup>
      </div>
      <div className="flex gap-3">
        <OrderForm
          dateFormat="MM/DD/YYYY"
          type="edit-order"
          renderTrigger={<Button variant="outline">Edit Order</Button>}
          orderData={ORDER}
          callbackFn={saved}
          currency="USD"
        />
        <CollectionItemForm
          renderTrigger={<Button variant="outline">Edit Item</Button>}
          itemData={ITEM}
          callbackFn={saved}
          currency="USD"
        />
        <ListFormDialog
          renderTrigger={<Button variant="outline">Edit List</Button>}
          title="Edit List"
          description="Change this List's title or description."
          initialTitle="Top shelf"
          initialDescription={"A line of a long description.\n".repeat(60)}
          submitLabel="Save"
          onSubmit={saved}
        />
        <Selection />
      </div>
    </main>
  );
}

const router = createRouter({
  routeTree: createRootRoute({ component: Page }),
  history: createMemoryHistory(),
});

const root = document.querySelector("#app");
if (!root) throw new Error("The harness has no #app");
ReactDOM.createRoot(root).render(
  <QueryClientProvider client={createQueryClient()}>
    <RouterProvider router={router} />
  </QueryClientProvider>,
);
