/**
 * Trailing-edge debounce.
 *
 * Realtime feeds in this app (challenges, open spots, live scores, chat list)
 * can emit several events per second while a match is live. Refetching the whole
 * list for each event multiplies network traffic on slow connections and makes
 * the UI thrash. Collapsing a burst into one refresh keeps the screen responsive.
 */
export function debounce<A extends unknown[]>(fn: (...args: A) => void, waitMs: number) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  const run = (...args: A) => {
    cancel();
    timer = setTimeout(() => {
      timer = null;
      fn(...args);
    }, waitMs);
  };
  return { run, cancel };
}
