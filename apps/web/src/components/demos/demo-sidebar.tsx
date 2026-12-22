import { Words } from "./words";

const GROUPS = [
  { label: "Overview", items: ["Dashboard", "Calendar", "Analytics", "Expenses"] },
  { label: "Library", items: ["Collection", "Orders", "Wishlist", "Lists", "Item Database"] },
  { label: "Account", items: ["Settings"] },
] as const;

/** The app's sidebar on its Orders page, as the two order demos show it. */
export function DemoSidebar({ aside, nav }: { readonly aside: string; readonly nav: string }) {
  return (
    <aside className={aside}>
      <Words size={14} ink strong>
        myakiba
      </Words>
      {GROUPS.map((group) => (
        <div key={group.label} className={nav} style={{ gap: 7 }}>
          <Words size={11}>{group.label}</Words>
          {group.items.map((item) => (
            <Words key={item} size={13} ink={item === "Orders"} strong={item === "Orders"}>
              {item}
            </Words>
          ))}
        </div>
      ))}
    </aside>
  );
}
