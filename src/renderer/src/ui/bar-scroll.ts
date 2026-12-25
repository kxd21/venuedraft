/**
 * Tool bars that hold more than fits.
 *
 * With two plans open, or a big interface size, a bar can be narrower than its
 * buttons. Then it scrolls sideways, and this adds what the browser leaves out:
 * a plain mouse wheel moves it, and the end with more to see fades out (the
 * data-more attribute, styled in room.css).
 *
 * Like glide.ts it is one set of document listeners, so every bar in
 * SCROLL_BARS gets it with no change to the component.
 */

export const SCROLL_BARS = [
  '.rs-tabs-list',
  '.rs-steps',
  '.rs-options',
  '.rs-context > .ribbon-quickbar',
  '.rs-context > .tool-options',
  '.rs-view',
  '.rs-tools > .editor-tool-actions',
  '.seat-bar',
  '.plan-3d-hud',
].join(', ');

/** Which ends of a scrolled strip have more to show. Within a pixel counts as the end. */
export function moreEnds(scrollLeft: number, clientWidth: number, scrollWidth: number): string {
  const ends: string[] = [];
  if (scrollLeft > 1) ends.push('left');
  if (scrollWidth - clientWidth - scrollLeft > 1) ends.push('right');
  return ends.join(' ');
}

function mark(bar: HTMLElement) {
  const scrolls = /auto|scroll/.test(getComputedStyle(bar).overflowX);
  const more = scrolls ? moreEnds(bar.scrollLeft, bar.clientWidth, bar.scrollWidth) : '';
  if ((bar.dataset.more ?? '') === more) return;
  if (more) bar.dataset.more = more;
  else delete bar.dataset.more;
}

let installed = false;

export function installBarScroll() {
  if (installed) return;
  installed = true;

  let frame = 0;
  const watched = new WeakSet<Element>();
  const queue = () => {
    frame ||= requestAnimationFrame(refresh);
  };
  const sizes = new ResizeObserver(queue);
  function refresh() {
    frame = 0;
    for (const bar of document.querySelectorAll<HTMLElement>(SCROLL_BARS)) {
      // A bar outgrows its box when a button in it does, so watch those too.
      for (const el of [bar, ...bar.children]) {
        if (watched.has(el)) continue;
        watched.add(el);
        sizes.observe(el);
      }
      mark(bar);
    }
  }

  new MutationObserver(queue).observe(document.body, { childList: true, subtree: true });
  document.addEventListener(
    'scroll',
    (event) => {
      if (event.target instanceof HTMLElement && event.target.matches(SCROLL_BARS)) mark(event.target);
    },
    { capture: true, passive: true },
  );
  document.addEventListener(
    'wheel',
    (event) => {
      // Sideways swipes already scroll, and Ctrl or a pinch is zoom.
      if (event.ctrlKey || event.metaKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      const bar = event.target instanceof Element ? event.target.closest<HTMLElement>(SCROLL_BARS) : null;
      if (!bar?.dataset.more) return;
      bar.scrollLeft += event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 32 : event.deltaY;
      event.preventDefault();
    },
    { passive: false },
  );
  queue();
}
