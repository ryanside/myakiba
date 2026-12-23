/** A router for a page rendered without one: no page before it, and no navigation. */
export const stillRouter = {
  history: { canGoBack: () => false, back: () => {} },
  latestLocation: { href: "/", state: {} },
  subscribe: () => () => {},
};
