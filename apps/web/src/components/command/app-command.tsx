import {
  Add01Icon,
  Folder01Icon,
  LibraryIcon,
  Loading03Icon,
  PackageIcon,
  SearchIcon,
  Store01Icon,
  UserIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { IconSvgElement } from "@hugeicons/react";
import { useRead } from "@/data/client";
import { searches } from "@/data/resources/search";
import { vocabulary } from "@/data/resources/vocabulary";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ItemBadges } from "@/components/add/item-badges";
import { PaymentBadge } from "@/components/orders/payment";
import { ThemedBadge } from "@/components/reui/badge";
import { ImageThumbnail } from "@/components/ui/image-thumbnail";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandFooter,
  CommandFooterHint,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { APP_COMMAND_NAVIGATION_ITEMS } from "@/lib/app-navigation";
import type { AppNavigationTarget } from "@/lib/app-navigation";
import { ITEM_SEARCH_MAX_LENGTH } from "@myakiba/contracts/search/schema";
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
import { getStatusVariant } from "@/lib/orders";
import { findShops } from "@/lib/vocabulary-suggestions";
import type { ShopMatch } from "@/lib/vocabulary-suggestions";

const TOKEN_SEPARATOR = /[^\p{L}\p{M}\p{N}]+/u;
const SEARCH_DEBOUNCE_MS = 200;

type CommandPage = {
  readonly title: string;
  readonly subtitle: string;
  readonly to: AppNavigationTarget | "/add";
  readonly icon: IconSvgElement;
  readonly keywords: readonly string[];
};

const NAVIGATION_PAGES: readonly CommandPage[] = APP_COMMAND_NAVIGATION_ITEMS.map((item) => ({
  ...item,
  subtitle: `Open ${item.title}`,
}));
const ADD_PAGE: CommandPage = {
  title: "Add items",
  subtitle: "Open the Add page to review your picks or search myakiba",
  to: "/add",
  icon: Add01Icon,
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

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  if (target.isContentEditable) {
    return true;
  }

  return (
    target.closest(
      "input, textarea, select, [contenteditable='true'], [role='textbox'], [role='combobox']",
    ) !== null
  );
}

function CommandLeadIcon({ icon }: { readonly icon: IconSvgElement }): React.JSX.Element {
  return (
    <div className="flex size-8 shrink-0 items-center justify-center rounded-md">
      <HugeiconsIcon icon={icon} className="size-4 text-muted-foreground" />
    </div>
  );
}

function ActionCommandItem({
  value,
  title,
  subtitle,
  leading,
  onSelect,
}: {
  readonly value: string;
  readonly title: string;
  readonly subtitle?: React.ReactNode;
  readonly leading: React.ReactNode;
  readonly onSelect: () => void;
}): React.JSX.Element {
  return (
    <CommandItem value={value} onSelect={onSelect} className="gap-3 py-2">
      {leading}
      <div className="min-w-0 flex-1">
        <div className="whitespace-normal break-words font-medium">{title}</div>
        {subtitle ? (
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
            {subtitle}
          </div>
        ) : null}
      </div>
    </CommandItem>
  );
}

function LoadingCommandItem({ label }: { readonly label: string }): React.JSX.Element {
  return (
    <CommandItem value={label} disabled className="gap-3 py-2">
      <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted">
        <HugeiconsIcon icon={Loading03Icon} className="size-4 animate-spin text-muted-foreground" />
      </div>
      <div className="text-sm text-muted-foreground">{label}</div>
    </CommandItem>
  );
}

function StatusCommandItem({
  title,
  subtitle,
}: {
  readonly title: string;
  readonly subtitle?: string;
}): React.JSX.Element {
  return (
    <CommandItem value={title} disabled className="gap-3 py-2">
      <CommandLeadIcon icon={SearchIcon} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm text-muted-foreground">{title}</div>
        {subtitle ? <div className="truncate text-xs text-muted-foreground">{subtitle}</div> : null}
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

  // A page named by the search comes first and opens at once. Settings and pages found by another
  // word wait for the results and follow them, so Enter never opens one in place of a result.
  const namedPages = NAVIGATION_PAGES.filter((page) => isNamed(page, query));
  const settingMatches = hasResults ? searchSettings(query).flatMap((group) => group.settings) : [];
  const morePages = hasResults
    ? [...NAVIGATION_PAGES, ADD_PAGE].filter(
        (page) => !isNamed(page, query) && hasWords(page, query),
      )
    : [];

  const closeCommand = (): void => {
    setOpen(false);
    setInputValue("");
  };

  const handleDialogChange = (nextOpen: boolean): void => {
    if (nextOpen) {
      setOpen(true);
    } else {
      closeCommand();
    }
  };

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
        : { to: "/items", search: { query: character.name.slice(0, ITEM_SEARCH_MAX_LENGTH) } },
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

      if (!open && isTypingTarget(event.target)) {
        return;
      }

      event.preventDefault();
      setOpen((currentOpen) => !currentOpen);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const pageRow = (page: CommandPage): React.JSX.Element => (
    <ActionCommandItem
      key={page.to}
      value={`navigate-${page.to}`}
      title={page.title}
      subtitle={page.subtitle}
      leading={<CommandLeadIcon icon={page.icon} />}
      onSelect={() => handleNavigate(page.to)}
    />
  );

  return (
    <>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="size-7"
        onClick={() => setOpen(true)}
      >
        <HugeiconsIcon icon={SearchIcon} className="cn-rtl-flip" />
        <span className="sr-only">Search</span>
      </Button>

      <CommandDialog
        open={open}
        onOpenChange={handleDialogChange}
        title="Global Command Palette"
        description="Open pages, add items, and search your lists, orders, items, characters, and shops."
        className="sm:max-w-2xl"
      >
        <Command shouldFilter={false} className="**:data-[selected=true]:bg-muted">
          <CommandInput
            value={inputValue}
            onValueChange={setInputValue}
            maxLength={ITEM_SEARCH_MAX_LENGTH}
            placeholder="Search items, orders, characters, shops, or pages…"
          />
          <CommandList className="max-h-104 mx-2">
            <CommandEmpty>No results found.</CommandEmpty>

            {namedPages.length > 0 ? (
              <CommandGroup heading="Navigate">{namedPages.map(pageRow)}</CommandGroup>
            ) : null}

            {isNamed(ADD_PAGE, query) ? (
              <CommandGroup heading="Actions">{pageRow(ADD_PAGE)}</CommandGroup>
            ) : null}

            {isSearching ? <LoadingCommandItem label="Searching…" /> : null}
            {couldNotSearch ? (
              <StatusCommandItem title="Could not search" subtitle={shownMessageOf(searchError)} />
            ) : null}

            {listResults.length > 0 ? (
              <CommandGroup heading="Lists">
                {listResults.map((list) => (
                  <ActionCommandItem
                    key={list.listId}
                    value={`list-${list.listId}`}
                    title={list.listTitle}
                    leading={<CommandLeadIcon icon={Folder01Icon} />}
                    onSelect={() => handleListOpen(list.listId)}
                  />
                ))}
              </CommandGroup>
            ) : null}

            {orderResults.length > 0 ? (
              <CommandGroup heading="Orders">
                {orderResults.map((order) => (
                  <ActionCommandItem
                    key={order.orderId}
                    value={`order-${order.orderId}`}
                    title={order.orderTitle}
                    subtitle={
                      <>
                        {order.shop ? <span className="min-w-0 truncate">{order.shop}</span> : null}
                        <ThemedBadge variant={getStatusVariant(order.status)} size="sm">
                          {order.status}
                        </ThemedBadge>
                        <PaymentBadge paid={order.paid} size="sm" />
                      </>
                    }
                    leading={
                      <ImageThumbnail
                        images={order.itemImages}
                        title={order.orderTitle}
                        fallbackIcon={<HugeiconsIcon icon={PackageIcon} className="size-4" />}
                        className="size-8 shrink-0 rounded-md"
                        showRemainingCount
                      />
                    }
                    onSelect={() => handleOrderOpen(order.orderId)}
                  />
                ))}
                <ActionCommandItem
                  value="orders-all"
                  title={`View all orders for “${query}”`}
                  leading={<CommandLeadIcon icon={NavigateIcon} />}
                  onSelect={handleViewAllOrders}
                />
              </CommandGroup>
            ) : null}

            {itemResults.length > 0 ? (
              <CommandGroup heading="Items">
                {itemResults.map((item) => (
                  <ActionCommandItem
                    key={item.itemId}
                    value={`item-${item.itemId}`}
                    title={item.title}
                    subtitle={
                      <>
                        {item.category}
                        <ItemBadges item={item} />
                      </>
                    }
                    leading={
                      <ImageThumbnail
                        images={item.image ? [item.image] : []}
                        title={item.title}
                        fallbackIcon={<HugeiconsIcon icon={LibraryIcon} className="size-4" />}
                        className="size-8 shrink-0 rounded-md"
                      />
                    }
                    onSelect={() => handleItemOpen(item)}
                  />
                ))}
                <ActionCommandItem
                  value="items-all"
                  title={`View all items for “${query}”`}
                  leading={<CommandLeadIcon icon={NavigateIcon} />}
                  onSelect={handleViewAllItems}
                />
              </CommandGroup>
            ) : null}

            {characterResults.length > 0 ? (
              <CommandGroup heading="Characters">
                {characterResults.map((character) => (
                  <ActionCommandItem
                    key={character.entryId}
                    value={`character-${character.entryId}`}
                    title={character.name}
                    subtitle={
                      character.ownedCount > 0
                        ? `${character.ownedCount} in Collection`
                        : "In Item Database"
                    }
                    leading={<CommandLeadIcon icon={UserIcon} />}
                    onSelect={() => handleCharacterOpen(character)}
                  />
                ))}
              </CommandGroup>
            ) : null}

            {shopResults.length > 0 ? (
              <CommandGroup heading="Shops">
                {shopResults.map((shop) => (
                  <ActionCommandItem
                    key={shop.name}
                    value={`shop-${shop.name}`}
                    title={shop.name}
                    subtitle={`${shop.count} in ${shop.page === "orders" ? "Orders" : "Collection"}`}
                    leading={<CommandLeadIcon icon={Store01Icon} />}
                    onSelect={() => handleShopOpen(shop)}
                  />
                ))}
              </CommandGroup>
            ) : null}

            {settingMatches.length > 0 ? (
              <CommandGroup heading="Settings">
                {settingMatches.map((setting) => {
                  const section = SETTINGS_SECTIONS[SETTINGS[setting].section];
                  return (
                    <ActionCommandItem
                      key={setting}
                      value={`setting-${setting}`}
                      title={SETTINGS[setting].title}
                      subtitle={section.label}
                      leading={<CommandLeadIcon icon={section.icon} />}
                      onSelect={() => handleSettingOpen(setting)}
                    />
                  );
                })}
              </CommandGroup>
            ) : null}

            {morePages.length > 0 ? (
              <CommandGroup heading="More pages">{morePages.map(pageRow)}</CommandGroup>
            ) : null}
          </CommandList>
          <CommandFooter>
            <CommandFooterHint keys={["↑", "↓"]} label="to navigate" />
            <CommandFooterHint keys={["↵"]} label="to select" />
            <CommandFooterHint keys={["esc"]} label="to close" />
          </CommandFooter>
        </Command>
      </CommandDialog>
    </>
  );
}
