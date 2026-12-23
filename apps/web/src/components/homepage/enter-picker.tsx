const NAMES = ["panel", "outline"];

/** For choosing: plays the page's opening each way. */
export function EnterPicker() {
  const chosen = globalThis.localStorage?.getItem("home-enter");
  if (globalThis.location?.search === "?plain") return null;
  return (
    <div className="fixed bottom-3 left-3 z-50 flex gap-0.5 rounded-full bg-neutral-900 p-1 text-xs text-white shadow-lg">
      {NAMES.map((name) => (
        <button
          key={name}
          type="button"
          className="rounded-full px-2.5 py-1 capitalize aria-pressed:bg-white aria-pressed:text-black"
          aria-pressed={(chosen === "outline" ? "outline" : "panel") === name}
          onClick={() => {
            localStorage.setItem("home-enter", name);
            window.scrollTo(0, 0);
            location.reload();
          }}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
