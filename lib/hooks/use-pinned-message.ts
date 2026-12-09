import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { VirtualizerHandle } from 'virtua';

import type { PinOpts } from '../types';
import { USER_SCROLL_EVENTS, getPinRoom } from '../utils';

/** A smooth scroll to the pinned message gets this long before the pin is enforced. */
const SETTLE_MS = 700;

type Key = string | number;

type Anchor = {
  key: Key;
  offset: number;
  smooth: boolean;
  /** Changes with each pin, so the same message can be pinned again. */
  seq: number;
};

type Params = {
  virtualizerHandle: RefObject<VirtualizerHandle | null>;
  scrollerElement: RefObject<HTMLDivElement | null>;
  spacerElement: RefObject<HTMLDivElement | null>;
  /** Index of each message in the virtualizer, by its key. */
  keysToIndexes: Map<Key, number>;
  /** The user took the list away from the pinned message. */
  onRelease: () => void;
};

const prefersReducedMotion = () =>
  typeof matchMedia === 'function' &&
  matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Keeps a message at the top of the viewport and leaves room under it,
 * so the content that comes after the message fills the room and does not move the list.
 *
 * The room is a spacer after the virtualizer, inside the scroller. It is not an item
 * of the virtualizer: the virtualizer keeps item sizes by index, so a tall item that changes
 * its size while items are added gives wrong offsets.
 * The spacer gives up the height that the new content takes, so the scroll size stays
 * the same while the content grows. When the content is taller than the viewport,
 * the room is used up and the list stays where it is.
 *
 * @internal
 */
export function usePinnedMessage({
  virtualizerHandle,
  scrollerElement,
  spacerElement,
  keysToIndexes,
  onRelease,
}: Params) {
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  // The pin holds until the user takes the list away. The room stays after that.
  const [held, setHeld] = useState(false);
  const state = useRef<{
    held: boolean;
    settling: boolean;
    placed: boolean;
    key?: Key;
  }>({ held: false, settling: false, placed: false });
  const room = useRef(0);
  const seq = useRef(0);

  const release = useRef(onRelease);
  useEffect(() => {
    release.current = onRelease;
  }, [onRelease]);

  const index = anchor ? keysToIndexes.get(anchor.key) : undefined;

  /** Sizes the room. Returns the scroll offset of the pinned message, if there is one. */
  const measure = useCallback(() => {
    const virtualizer = virtualizerHandle.current;
    const spacer = spacerElement.current;
    if (!virtualizer || !spacer) {
      return;
    }
    if (!anchor || index === undefined) {
      room.current = 0;
      spacer.style.height = '0px';
      return;
    }
    const top = Math.max(0, virtualizer.getItemOffset(index) - anchor.offset);
    room.current = getPinRoom(
      top,
      virtualizer.viewportSize,
      virtualizer.scrollSize,
    );
    spacer.style.height = `${room.current}px`;
    return top;
  }, [anchor, index, virtualizerHandle, spacerElement]);

  /** Sizes the room, and puts the list back on the pinned message if a size change moved it up. */
  const sync = useCallback(() => {
    const top = measure();
    const scroller = scrollerElement.current;
    const { held, settling, placed } = state.current;
    if (top === undefined || !scroller) {
      return;
    }
    if (held && placed && !settling && scroller.scrollTop < top - 1) {
      scroller.scrollTop = top;
    }
    // The room is used up and nothing holds the list: the pin has no effect any more.
    if (!held && placed && room.current === 0) {
      setAnchor(null);
    }
  }, [measure, scrollerElement]);

  // Before paint on every render: new content and the room it takes land together.
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(sync);

  const stop = useCallback(() => {
    if (!state.current.held) {
      return;
    }
    state.current.held = false;
    setHeld(false);
    release.current();
  }, []);

  // A new pin: scroll the message to the top. User input lets go of the pin.
  useEffect(() => {
    const scroller = scrollerElement.current;
    if (!anchor || !scroller) {
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Two frames: the virtualizer measures the new items first.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const top = measure();
        if (top === undefined) {
          return;
        }
        const smooth = anchor.smooth && !prefersReducedMotion();
        state.current.placed = true;
        state.current.settling = smooth;
        scroller.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' });
        if (!smooth) {
          return;
        }
        const settled = () => {
          state.current.settling = false;
          sync();
        };
        scroller.addEventListener('scrollend', settled, { once: true });
        timer = setTimeout(settled, SETTLE_MS);
      });
    });
    USER_SCROLL_EVENTS.forEach(type =>
      scroller.addEventListener(type, stop, { passive: true }),
    );
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      USER_SCROLL_EVENTS.forEach(type =>
        scroller.removeEventListener(type, stop),
      );
    };
    // Keyed on the pin: `measure` and `sync` change with the content.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [anchor?.seq, scrollerElement, stop]);

  const pin = useCallback((key: Key, opts: PinOpts = {}) => {
    seq.current += 1;
    state.current = { held: true, settling: false, placed: false, key };
    setHeld(true);
    setAnchor({
      key,
      offset: opts.offset ?? 0,
      smooth: opts.smooth ?? false,
      seq: seq.current,
    });
  }, []);

  const getHeldKey = useCallback(
    () => (state.current.held ? state.current.key : undefined),
    [],
  );

  /** Lets go of the pin and drops the room that the content has not filled. */
  const clear = useCallback(() => {
    stop();
    setAnchor(null);
  }, [stop]);

  return {
    /** Key of the message the room belongs to. */
    anchorKey: anchor?.key,
    /** Index of that message in the virtualizer. */
    anchorIndex: index,
    /**
     * Key of the message the pin holds the list on, as of now: set when `pin` is called,
     * before the render that shows it.
     */
    getHeldKey,
    /** True while the pin holds the list on the message. */
    held: held && Boolean(anchor),
    /** Current height of the room. */
    room,
    pin,
    unpin: stop,
    clear,
    sync,
  };
}
