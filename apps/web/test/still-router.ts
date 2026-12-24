export const stillRouter = {
  history: { canGoBack: () => false, back: () => {} },
  latestLocation: { href: "/", state: {} },
  subscribe: () => () => {},
};
