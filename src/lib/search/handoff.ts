/**
 * Module-private handoff for the directory's free-text search term.
 *
 * The term never lives on a window global or in the address. The head boot
 * script captures and scrubs it before hydration or analytics can observe the
 * URL, and the hero form passes its term through history state so a full
 * static page load can pick it up without a GET `q` request.
 */
const HANDOFF_KEY = 'epixtoolsSearchQuery';

let initialQuery: string | null = null;
let captured = false;

function stateObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** Read and clear the pending hero-form query from history state. */
function takeHistoryQuery(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const state = window.history.state;
    if (!state || typeof state !== 'object' || !(HANDOFF_KEY in state)) return null;
    const value = stateObject(state)[HANDOFF_KEY];
    const rest = { ...stateObject(state) };
    delete rest[HANDOFF_KEY];
    const clean = Object.keys(rest).length > 0 ? rest : null;
    try {
      window.history.replaceState(clean, '');
    } catch {
      // The query still stays in memory even if history writes are blocked.
    }
    return typeof value === 'string' ? value : null;
  } catch {
    return null;
  }
}

/** Remove every `q` search parameter from the address and return the first one. */
export function stripQueryFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const url = new URL(window.location.href);
    let query: string | null = null;
    let changed = false;
    for (const key of Array.from(url.searchParams.keys())) {
      if (key.toLowerCase() === 'q') {
        if (query === null) query = url.searchParams.get(key);
        url.searchParams.delete(key);
        changed = true;
      }
    }
    if (changed) {
      const search = url.searchParams.toString();
      const clean = `${url.pathname}${search ? `?${search}` : ''}${url.hash}`;
      try {
        window.history.replaceState(window.history.state, '', clean);
      } catch {
        // Shareable URLs are best-effort; the captured term still works in memory.
      }
    }
    return query;
  } catch {
    return null;
  }
}

/** Capture the incoming directory term once, before hydration or analytics. */
export function captureInitialQuery(): void {
  if (captured || typeof window === 'undefined') return;
  captured = true;
  const fromUrl = stripQueryFromUrl();
  const fromHistory = takeHistoryQuery();
  const query = fromUrl ?? fromHistory;
  if (query !== null) initialQuery = query;
}

/** Take the captured directory term out of memory; later reads return null. */
export function takeInitialQuery(): string | null {
  captureInitialQuery();
  const query = initialQuery;
  initialQuery = null;
  return query;
}

/**
 * Open the directory with a hero-form term without putting it in the request:
 * the term travels in the session history state of the new entry and the
 * destination reloads it as a normal static page.
 */
export function openDirectoryWithQuery(target: string, query: string): void {
  if (typeof window === 'undefined') return;
  if (query.trim() === '') {
    window.location.assign(target);
    return;
  }
  try {
    window.history.pushState(
      { ...stateObject(window.history.state), [HANDOFF_KEY]: query },
      '',
      target,
    );
    window.location.reload();
  } catch {
    window.location.assign(target);
  }
}
