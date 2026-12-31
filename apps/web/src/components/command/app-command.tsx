import { PlusIcon } from "@/components/icons/plus-icon";
import { FolderIcon } from "@/components/icons/folder-icon";
import { LibraryIcon } from "@/components/icons/library-icon";
import { Loader3Icon } from "@/components/icons/loader-3-icon";
import { PackageIcon } from "@/components/icons/package-icon";
import { SearchIcon } from "@/components/icons/search-icon";
import { StoreIcon } from "@/components/icons/store-icon";
import { UserIcon } from "@/components/icons/user-icon";
import { useRead } from "@/data/client";
import { searches } from "@/data/resources/search";
import { vocabulary } from "@/data/resources/vocabulary";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PaymentBadge } from "@/components/orders/payment";
import { ImageThumbnail } from "@/components/ui/image-thumbnail";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandDialogInput,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { APP_COMMAND_NAVIGATION_ITEMS } from "@/lib/app-navigation";
import type { AppNavigationTarget } from "@/lib/app-navigation";
import { SEARCH_MAX_LENGTH } from "@myakiba/contracts/shared/constants";
import type { SearchCommandData } from "@myakiba/contracts/search/schema";
import { recordDestination } from "@/components/record-link";
import {
  SETTINGS,
  SETTINGS_SECTIONS,
  searchSettings,
  settingAnchor,
} from "@/components/settings/settings-registry";
import type { SettingId } from "@/components/settings/settings-registry";
import { shownMessageOf } from "@/data/api";
import { NavigateIcon } from "@/lib/icons";
import type { IconComponent } from "@/lib/icons";
import { getCategoryColor } from "@/lib/category-colors";
import { isTypingTarget } from "@/lib/keyboard";
import { StatusLabel } from "@/components/order-status";
import { cn } from "@/lib/utils";
import { findShops } from "@/lib/vocabulary-suggestions";
import type { ShopMatch } from "@/lib/vocabulary-suggestions";

const TOKEN_SEPARATOR = /[^\p{L}\p{M}\p{N}]+/u;
const SEARCH_DEBOUNCE_MS = 200;

type CommandPage = {
  readonly title: string;
  readonly to: AppNavigationTarget | "/add";
  readonly icon: IconComponent;
  readonly keywords: readonly string[];
};

const ADD_PAGE: CommandPage = {
  title: "Add items",
  to: "/add",
  icon: PlusIcon,
  keywords: [
    "add",
    "pick",
    "picks",
    "collection",
    "order",
    "wishlist",
    "item",
    "mfc",
    "myfigurecollection",
  ],
};
const PAGES: readonly CommandPage[] = [...APP_COMMAND_NAVIGATION_ITEMS, ADD_PAGE];
const SHOP_RESULT_LIMIT = 3;
const NO_RESULTS: SearchCommandData = {
  itemResults: [],
  characterResults: [],
  orderResults: [],
  listResults: [],
};

function getTerms(value: string): readonly string[] {
  return value
    .toLowerCase()
    .split(TOKEN_SEPARATOR)
    .filter((term) => term.length > 0);
}

function isNamed({ title }: CommandPage, query: string): boolean {
  return title.toLowerCase().startsWith(query.toLowerCase());
}

function hasWords({ title, keywords }: CommandPage, query: string): boolean {
  const queryTerms = getTerms(query);
  const pageTerms = [title, ...keywords].flatMap(getTerms);

  return (
    queryTerms.length > 0 &&
    queryTerms.every((queryTerm) => pageTerms.some((pageTerm) => pageTerm.startsWith(queryTerm)))
  );
}

const ROW = "min-h-9 gap-3 rounded-lg! px-3 py-1.5 pointer-coarse:min-h-11 *:[svg]:hidden";
const ROW_ICON =
  "size-4 text-muted-foreground group-data-[selected=true]/command-item:text-foreground";
const PICTURE = "size-8 shrink-0 rounded-md";

function Leading({ children }: { readonly children: React.ReactNode }): React.JSX.Element {
  return <span className="flex w-(--leading-width) shrink-0 justify-center">{children}</span>;
}

function ResultGroup({
  heading,
  children,
}: {
  readonly heading?: string;
  readonly children: React.ReactNode;
}): React.JSX.Element {
  return (
    <CommandGroup heading={heading} className="p-0 not-first:mt-2 **:[[cmdk-group-heading]]:px-3">
      {children}
    </CommandGroup>
  );
}

function ResultRow({
  value,
  title,
  detail,
  leading,
  onSelect,
}: {
  readonly value: string;
  readonly title: string;
  readonly detail?: React.ReactNode;
  readonly leading: React.ReactNode;
  readonly onSelect: () => void;
}): React.JSX.Element {
  return (
    <CommandItem
      value={value}
      onSelect={onSelect}
      className={cn(ROW, "data-selected:bg-foreground/8 data-selected:inset-ring-0")}
    >
      <Leading>{leading}</Leading>
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{title}</div>
        {detail ? (
          <div className="flex items-center gap-x-3 text-xs text-muted-foreground *:data-[slot=badge]:h-4 *:data-[slot=badge]:px-1">
            {detail}
          </div>
        ) : null}
      </div>
    </CommandItem>
  );
}

function ViewAllRow({
  value,
  title,
  onSelect,
}: {
  readonly value: string;
  readonly title: string;
  readonly onSelect: () => void;
}): React.JSX.Element {
  return (
    <ResultRow
      value={value}
      title={title}
      leading={<NavigateIcon className={ROW_ICON} />}
      onSelect={onSelect}
    />
  );
}

function StatusRow({
  title,
  detail,
  leading,
}: {
  readonly title: string;
  readonly detail?: string;
  readonly leading: React.ReactNode;
}): React.JSX.Element {
  return (
    <CommandItem
      value={title}
      disabled
      className={cn(ROW, "text-muted-foreground data-[disabled=true]:opacity-100")}
    >
      <Leading>{leading}</Leading>
      <div className="min-w-0 flex-1 break-words">
        <div>{title}</div>
        {detail ? <div className="text-xs">{detail}</div> : null}
      </div>
    </CommandItem>
  );
}

export function AppCommand(): React.JSX.Element {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const query = inputValue.trim();
  const debouncedQuery = useDebouncedValue(query, SEARCH_DEBOUNCE_MS);
  const isSearchPending = query.length > 0 && query !== debouncedQuery;

  const search = useRead(searches.command, debouncedQuery, { enabled: debouncedQuery.length > 0 });
  const shops = useRead(vocabulary, undefined, { enabled: open });
  const isSearching =
    isSearchPending || (query.length > 0 && (search.isLoading || shops.isLoading));
  const searchError = query.length > 0 ? (search.error ?? shops.error) : null;
  // Offline, react-query pauses a read, which is then neither loading nor failed.
  const isOffline = [search, shops].some((read) => read.isPending && read.isPaused);
  const couldNotSearch = query.length > 0 && !isSearching && (searchError !== null || isOffline);
  const hasResults = query.length > 0 && !isSearching;
  const { itemResults, characterResults, orderResults, listResults } =
    (hasResults && search.data) || NO_RESULTS;
  const shopResults = hasResults
    ? findShops(shops.data?.shops ?? [], query, SHOP_RESULT_LIMIT)
    : [];

  const namedPages = PAGES.filter((page) => isNamed(page, query));
  const settingMatches = hasResults ? searchSettings(query).flatMap((group) => group.settings) : [];
  const morePages = hasResults
    ? PAGES.filter((page) => !isNamed(page, query) && hasWords(page, query))
    : [];

  const openCommand = (): void => {
    setInputValue("");
    setOpen(true);
  };

  const closeCommand = (): void => setOpen(false);

  const handleNavigate = (to: CommandPage["to"]): void => {
    closeCommand();
    void navigate({ to });
  };

  const handleSettingOpen = (setting: SettingId): void => {
    closeCommand();
    void navigate({
      to: "/settings",
      search: { section: SETTINGS[setting].section },
      hash: settingAnchor(setting),
      hashScrollIntoView: { block: "center" },
    });
  };

  const handleListOpen = (listId: string): void => {
    closeCommand();
    void navigate(recordDestination({ kind: "list", id: listId }));
  };

  const handleOrderOpen = (orderId: string): void => {
    closeCommand();
    void navigate(recordDestination({ kind: "order", id: orderId }));
  };

  const handleItemOpen = (item: SearchCommandData["itemResults"][number]): void => {
    closeCommand();
    void navigate(
      recordDestination({ kind: "item", id: item.itemId, externalId: item.externalId }),
    );
  };

  const handleCharacterOpen = (character: SearchCommandData["characterResults"][number]): void => {
    closeCommand();
    void navigate(
      character.ownedCount > 0
        ? { to: "/collection", search: { entries: [character.entryId] } }
        : { to: "/items", search: { query: character.name.slice(0, SEARCH_MAX_LENGTH) } },
    );
  };

  const handleShopOpen = ({ page, spellings }: ShopMatch): void => {
    closeCommand();
    void navigate({
      to: page === "orders" ? "/orders" : "/collection",
      search: { shop: spellings },
    });
  };

  const handleViewAllOrders = (): void => {
    closeCommand();
    void navigate({
      to: "/orders",
      search: {
        search: query,
      },
    });
  };

  const handleViewAllItems = (): void => {
    closeCommand();
    void navigate({
      to: "/items",
      search: { query },
    });
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || (!event.metaKey && !event.ctrlKey) || event.shiftKey) {
        return;
      }

      // The menu's own search box keeps the focus until the menu has faded out.
      const isFadingOut =
        event.target instanceof Element && event.target.closest("[data-closed]") !== null;
      if (!open && !isFadingOut && isTypingTarget(event.target)) {
        return;
      }

      event.preventDefault();
      if (!open) setInputValue("");
      setOpen(!open);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const pageRow = (page: CommandPage): React.JSX.Element => (
    <ResultRow
      key={page.to}
      value={`navigate-${page.to}`}
      title={page.title}
      leading={<page.icon className={ROW_ICON} />}
      onSelect={() => handleNavigate(page.to)}
    />
  );

  return (
    <>
      <Button type="button" size="icon" variant="ghost" onClick={openCommand}>
        <SearchIcon className="cn-rtl-flip" />
        <span className="sr-only">Search</span>
      </Button>

      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        onOpenChangeComplete={(isOpen) => {
          // Cleared any sooner, the results would turn into pages while the menu fades out.
          if (!isOpen) setInputValue("");
        }}
        title="Global Command Palette"
        description="Open pages, add items, and search your lists, orders, items, characters, and shops."
        className="sm:max-w-xl"
      >
        <Command shouldFilter={false} className="rounded-none! bg-transparent p-0">
          <CommandDialogInput
            value={inputValue}
            onValueChange={setInputValue}
            maxLength={SEARCH_MAX_LENGTH}
            placeholder="Search…"
          />
          <CommandList
            className={cn(
              "max-h-112 scroll-py-2 p-2",
              query ? "[--leading-width:--spacing(8)]" : "[--leading-width:--spacing(4)]",
            )}
          >
            <CommandEmpty className="text-muted-foreground">No results found.</CommandEmpty>

            {namedPages.length > 0 ? (
              <ResultGroup heading={query ? "Pages" : undefined}>
                {namedPages.map(pageRow)}
              </ResultGroup>
            ) : null}

            {isSearching ? (
              <StatusRow
                title="Searching…"
                leading={<Loader3Icon className="size-4 animate-spin" />}
              />
            ) : null}
            {couldNotSearch ? (
              <StatusRow
                title="Could not search"
                detail={shownMessageOf(searchError)}
                leading={<SearchIcon className="size-4" />}
              />
            ) : null}

            {listResults.length > 0 ? (
              <ResultGroup heading="Lists">
                {listResults.map((list) => (
                  <ResultRow
                    key={list.listId}
                    value={`list-${list.listId}`}
                    title={list.listTitle}
                    leading={<FolderIcon className={ROW_ICON} />}
                    onSelect={() => handleListOpen(list.listId)}
                  />
                ))}
              </ResultGroup>
            ) : null}

            {orderResults.length > 0 ? (
              <ResultGroup heading="Orders">
                {orderResults.map((order) => (
                  <ResultRow
                    key={order.orderId}
                    value={`order-${order.orderId}`}
                    title={order.orderTitle}
                    detail={
                      <>
                        {order.shop ? <span className="min-w-0 truncate">{order.shop}</span> : null}
                        <span className="shrink-0 text-foreground">
                          <StatusLabel status={order.status} />
                        </span>
                        <PaymentBadge paid={order.paid} size="sm" />
                      </>
                    }
                    leading={
                      <ImageThumbnail
                        images={order.itemImages}
                        title={order.orderTitle}
                        fallbackIcon={<PackageIcon className={ROW_ICON} />}
                        className={PICTURE}
                        showRemainingCount
                      />
                    }
                    onSelect={() => handleOrderOpen(order.orderId)}
                  />
                ))}
                <ViewAllRow
                  value="orders-all"
                  title="View all orders"
                  onSelect={handleViewAllOrders}
                />
              </ResultGroup>
            ) : null}

            {itemResults.length > 0 ? (
              <ResultGroup heading="Items">
                {itemResults.map((item) => (
                  <ResultRow
                    key={item.itemId}
                    value={`item-${item.itemId}`}
                    title={item.title}
                    detail={
                      item.category ? (
                        <span style={{ color: getCategoryColor(item.category) }}>
                          {item.category}
                        </span>
                      ) : null
                    }
                    leading={
                      <ImageThumbnail
                        images={item.image ? [item.image] : []}
                        title={item.title}
                        fallbackIcon={<LibraryIcon className={ROW_ICON} />}
                        className={PICTURE}
                      />
                    }
                    onSelect={() => handleItemOpen(item)}
                  />
                ))}
                <ViewAllRow
                  value="items-all"
                  title="View all items"
                  onSelect={handleViewAllItems}
                />
              </ResultGroup>
            ) : null}

            {characterResults.length > 0 ? (
              <ResultGroup heading="Characters">
                {characterResults.map((character) => (
                  <ResultRow
                    key={character.entryId}
                    value={`character-${character.entryId}`}
                    title={character.name}
                    detail={
                      character.ownedCount > 0
                        ? `${character.ownedCount} in Collection`
                        : "In Item Database"
                    }
                    leading={<UserIcon className={ROW_ICON} />}
                    onSelect={() => handleCharacterOpen(character)}
                  />
                ))}
              </ResultGroup>
            ) : null}

            {shopResults.length > 0 ? (
              <ResultGroup heading="Shops">
                {shopResults.map((shop) => (
                  <ResultRow
                    key={shop.name}
                    value={`shop-${shop.name}`}
                    title={shop.name}
                    detail={`${shop.count} in ${shop.page === "orders" ? "Orders" : "Collection"}`}
                    leading={<StoreIcon className={ROW_ICON} />}
                    onSelect={() => handleShopOpen(shop)}
                  />
                ))}
              </ResultGroup>
            ) : null}

            {settingMatches.length > 0 ? (
              <ResultGroup heading="Settings">
                {settingMatches.map((setting) => {
                  const section = SETTINGS_SECTIONS[SETTINGS[setting].section];
                  return (
                    <ResultRow
                      key={setting}
                      value={`setting-${setting}`}
                      title={SETTINGS[setting].title}
                      detail={section.label}
                      leading={<section.icon className={ROW_ICON} />}
                      onSelect={() => handleSettingOpen(setting)}
                    />
                  );
                })}
              </ResultGroup>
            ) : null}

            {morePages.length > 0 ? (
              <ResultGroup heading="More pages">{morePages.map(pageRow)}</ResultGroup>
            ) : null}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
