import {
  type Ref,
  type ReactElement,
  type CSSProperties,
  Fragment,
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  type ScrollToIndexOpts,
  type VirtualizerHandle,
  Virtualizer,
} from 'virtua';

import {
  useProps,
  useCompareMessages,
  useSeenIdsTracking,
  usePinnedMessage,
} from './hooks';
import { IDX_NOT_FOUND, PREFIX_ID, SUFFIX_ID } from './const';
import type {
  MessageId,
  ChatViewerHandle,
  ChatViewerPropsWithRef,
  ChatViewerProps,
  IdentifiableMessage,
  PinOpts,
} from './types';
import {
  getFirstMappedIndexInRange,
  getLastMappedIndexInRange,
  getViewportEndOffset,
  isAtBottom,
  isAtTop,
  normalizeNegativeIndex,
  toItem,
  USER_SCROLL_EVENTS,
} from './utils';

/**
 * ChatViewer component with forwarded ref.
 * @internal
 */
/*
  The room under a pinned message. Not a scroll anchor: the browser would scroll the list
  to keep the spacer in place each time the content above it grows.
*/
/** A scroll to the bottom that ended above it is repeated this many times at most. */
const MAX_BOTTOM_RETRIES = 3;

const PIN_SPACER_STYLE: CSSProperties = {
  flex: 'none',
  height: 0,
  overflowAnchor: 'none',
};

function ChatViewerWithRef<M extends IdentifiableMessage>(
  props: ChatViewerProps<M>,
  ref: Ref<ChatViewerHandle<M>>,
) {
  const {
    style,
    className,
    scrollerStyle,
    scrollerClassName,
    scrollerRef,
    getKey,
    pinnedId,
    pinOpts,
    alignment,
    overscan,
    bufferSize,
    keepMountedIndexes,
    keepMountedIds,
    ssrCount,
    messages,
    renderMessage,
    prefix,
    suffix,
    historyEndOffset,
    onHistoryEndReached,
    onScroll,
    onScrollEnd,
    onWheel,
    onKeyDown,
    onOlderMessages,
    onNewerMessages,
    onAtTop,
    onAtBottom,
    onPrefixDisplay,
    onSuffixDisplay,
    onContentResize,
    onUnpin,
  } = useProps<M>(props);
  const handle = ref as Ref<ChatViewerHandle<M>>;
  const virtualizerHandle = useRef<VirtualizerHandle>(null);
  const scrollerElement = useRef<HTMLDivElement | null>(null);
  // False until the browser measured the content for the first time.
  // Without a ResizeObserver there is no such moment to wait for.
  const measured = useRef(typeof ResizeObserver === 'undefined');
  // How many times a scroll that ended above the bottom is sent to the bottom again.
  // 0 when the last scroll was not `scrollToBottom`, or the user took over.
  const bottomRetries = useRef(0);
  const spacerElement = useRef<HTMLDivElement | null>(null);
  const [atTop, setAtTop] = useState(false);
  const [atBottom, setAtBottom] = useState(true);
  const { prepended: older, appended: newer } = useCompareMessages(
    messages,
    getKey,
  );
  const reverse = alignment === 'bottom';

  /*
    *shift* means *layout shift*.
    This property indicates whether viewport content is shifted or not.
    It allows us to lock scroll ignoring position of the elements in the parent.
    For chat viewer it happens only when older messages are prepended.
    Issue: https://github.com/inokawa/virtua/issues/284#issuecomment-2269920855
  */
  const shift = Boolean(older.length);

  const prefixItem = useMemo(
    () => (prefix ? toItem(PREFIX_ID, prefix) : null),
    [prefix],
  );
  const prefixDisplayed = Boolean(prefixItem);

  const suffixItem = useMemo(
    () => (suffix ? toItem(SUFFIX_ID, suffix) : null),
    [suffix],
  );
  const suffixDisplayed = Boolean(suffixItem);

  const items = useMemo(
    () => [
      ...(prefixItem ? [prefixItem] : []),
      ...messages.map((message, index, messages) =>
        toItem<M>(
          message.id,
          renderMessage(message, index, messages),
          getKey?.(message),
        ),
      ),
      ...(suffixItem ? [suffixItem] : []),
    ],
    [messages, prefixItem, renderMessage, suffixItem, getKey],
  );

  const [idsToIndexes, indexesToIds] = useMemo<
    [Map<MessageId<M>, number>, Map<number, MessageId<M>>]
  >(() => {
    const prefixOffset = prefixItem ? 1 : 0;
    return [
      new Map<MessageId<M>, number>(
        messages.map((message, index) => [message.id, index + prefixOffset]),
      ),
      new Map<number, MessageId<M>>(
        messages.map((message, index) => [index + prefixOffset, message.id]),
      ),
    ];
  }, [messages, prefixItem]);

  // A pinned message is found by its key, so it stays pinned when its id changes.
  const [idsToKeys, keysToIndexes] = useMemo<
    [Map<M['id'], string | number>, Map<string | number, number>]
  >(() => {
    const prefixOffset = prefixItem ? 1 : 0;
    const keyOf = (message: M) => (getKey ? getKey(message) : message.id);
    return [
      new Map(messages.map(message => [message.id, keyOf(message)])),
      new Map(
        messages.map((message, index) => [
          keyOf(message),
          index + prefixOffset,
        ]),
      ),
    ];
  }, [messages, prefixItem, getKey]);

  const releasePin = useRef(() => {});
  const onPinRelease = useCallback(() => releasePin.current(), []);
  const pinned = usePinnedMessage({
    virtualizerHandle,
    scrollerElement,
    spacerElement,
    keysToIndexes,
    onRelease: onPinRelease,
  });
  const {
    pin,
    unpin,
    clear,
    getHeldKey,
    anchorIndex,
    anchorKey,
    room: pinRoom,
  } = pinned;

  const pinById = useCallback(
    (id: M['id'], opts?: PinOpts) => {
      const key = idsToKeys.get(id);
      if (key !== undefined) {
        pin(key, opts);
      }
    },
    [idsToKeys, pin],
  );

  // The `pinnedId` prop. The same message under a new id is not pinned again.
  // Cleared, it drops the room too: the app ended the pin, so nothing will fill it.
  const pinnedKey =
    pinnedId === undefined ? undefined : idsToKeys.get(pinnedId);
  const pinProps = useRef({ pinById, pinOpts, anchorKey });
  useEffect(() => {
    pinProps.current = { pinById, pinOpts, anchorKey };
  }, [pinById, pinOpts, anchorKey]);
  useEffect(() => {
    if (pinnedId === undefined) {
      clear();
      return;
    }
    const { pinById, pinOpts, anchorKey } = pinProps.current;
    if (pinnedKey !== undefined && pinnedKey !== anchorKey) {
      pinById(pinnedId, pinOpts);
    }
    // Keyed on the message, not on its id.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [pinnedKey, pinnedId === undefined, clear]);

  const keepMounted = useMemo(() => {
    const pinnedIndexes = anchorIndex === undefined ? [] : [anchorIndex];
    if (keepMountedIndexes) {
      return [...keepMountedIndexes, ...pinnedIndexes];
    }
    if (keepMountedIds) {
      return [
        ...keepMountedIds
          .map(id => idsToIndexes.get(id))
          .filter((index): index is number => index !== undefined),
        ...pinnedIndexes,
      ];
    }
    return pinnedIndexes;
  }, [keepMountedIndexes, keepMountedIds, idsToIndexes, anchorIndex]);

  const {
    newestSeenId,
    newestSeenIndex,
    oldestSeenId,
    oldestSeenIndex,
    trackSeen,
  } = useSeenIdsTracking(
    {
      virtualizerHandle,
      vListHandle: virtualizerHandle,
      idsToIndexes,
      indexesToIds,
    },
    messages,
  );

  /*
    The content size at which the chat was last known to be at the bottom:
    `null` before the first scroll event, `undefined` after the user scrolled away
    or the list was sent somewhere else than the bottom.
    `atBottom` comes from scroll events, and the scroll event of our own "scroll to bottom"
    can arrive after the content grew again. This value does not have that race.
  */
  const bottomSize = useRef<number | null | undefined>(null);

  /** The furthest the list scrolls. The room under a pinned message is part of it. */
  const getMaxOffset = useCallback(() => {
    const virtualizer = virtualizerHandle.current;
    return virtualizer
      ? Math.max(
          0,
          virtualizer.scrollSize + pinRoom.current - virtualizer.viewportSize,
        )
      : 0;
  }, [pinRoom]);

  /** Where a scroll to an item ends: virtua's target, clamped to what the list can reach. */
  const getItemTarget = useCallback(
    (index: number, opts?: ScrollToIndexOpts) => {
      const virtualizer = virtualizerHandle.current;
      const scroller = scrollerElement.current;
      if (!virtualizer || !scroller) {
        return;
      }
      const size = virtualizer.getItemSize(index);
      const { viewportSize } = virtualizer;
      const align =
        opts?.align === 'end'
          ? size - viewportSize
          : opts?.align === 'center'
            ? (size - viewportSize) / 2
            : 0;
      const target =
        virtualizer.getItemOffset(index) + align + (opts?.offset ?? 0);
      return Math.min(getMaxOffset(), Math.max(0, target));
    },
    [getMaxOffset],
  );

  /*
    A scroll the handle is asked for.
    It lets go of a pinned message: the app takes the list somewhere else.
    A scroll that would not move the list is not started. Virtua leaves its scrolling state
    only on a scroll event, and a list that does not move fires none: a smooth scroll would
    keep the list's range locked and hold back size corrections.
  */
  const startScroll = useCallback(
    (target: number | undefined) => {
      unpin();
      const scroller = scrollerElement.current;
      if (target === undefined || !scroller) {
        bottomRetries.current = 0;
        return true;
      }
      // Before the first measurement the sizes are estimates: the target is not known yet.
      const known =
        measured.current && (virtualizerHandle.current?.viewportSize ?? 0) > 0;
      if (known && Math.abs(target - scroller.scrollTop) < 1) {
        // A scroll to the bottom that is still on its way keeps going there.
        return false;
      }
      bottomRetries.current = 0;
      if (getMaxOffset() - target >= 1) {
        // Not to the bottom: the followers do not pull the list back meanwhile.
        bottomSize.current = undefined;
      }
      return true;
    },
    [unpin, getMaxOffset],
  );

  const handlers = useMemo<ChatViewerHandle<M>>(() => {
    /** Scrolls to an item. False when the list is there already and nothing scrolled. */
    const scrollIndex = (index: number, opts?: ScrollToIndexOpts) => {
      if (!startScroll(getItemTarget(index, opts))) {
        return false;
      }
      virtualizerHandle.current?.scrollToIndex(
        index,
        // A smooth scroll goes to an offset that is known when it starts.
        // Before the first measurement that offset comes from estimated sizes.
        measured.current || !opts?.smooth ? opts : { ...opts, smooth: false },
      );
      return true;
    };
    return {
      virtualizerHandle: virtualizerHandle.current,
      vListHandle: virtualizerHandle.current,
      scrollOffset: virtualizerHandle.current?.scrollOffset,
      scrollSize: virtualizerHandle.current?.scrollSize,
      viewportSize: virtualizerHandle.current?.viewportSize,
      atTop,
      atBottom,
      // As of now, not as of the last render: a follower that waits a frame before it scrolls
      // sees a pin set meanwhile.
      get pinnedId() {
        const key = getHeldKey();
        const index = key === undefined ? undefined : keysToIndexes.get(key);
        return index === undefined
          ? undefined
          : (indexesToIds.get(index) as M['id'] | undefined);
      },
      idsToIndexes,
      indexesToIds,
      newestSeenId,
      newestSeenIndex,
      oldestSeenId,
      oldestSeenIndex,
      get oldestIndexInViewport() {
        const virtualizer = virtualizerHandle.current;
        return (
          virtualizer?.findItemIndex(virtualizer.scrollOffset) ?? IDX_NOT_FOUND
        );
      },
      get oldestIdInViewport() {
        const index = getFirstMappedIndexInRange(
          indexesToIds,
          this.oldestIndexInViewport,
          this.newestIndexInViewport,
        );
        return index === undefined ? undefined : indexesToIds.get(index);
      },
      get newestIndexInViewport() {
        const virtualizer = virtualizerHandle.current;
        return virtualizer
          ? virtualizer.findItemIndex(
              getViewportEndOffset(
                virtualizer.scrollOffset,
                virtualizer.viewportSize,
              ),
            )
          : IDX_NOT_FOUND;
      },
      get newestIdInViewport() {
        const index = getLastMappedIndexInRange(
          indexesToIds,
          this.oldestIndexInViewport,
          this.newestIndexInViewport,
        );
        return index === undefined ? undefined : indexesToIds.get(index);
      },
      isIndexInViewport(index: number) {
        const idx = normalizeNegativeIndex(index, items.length);
        return (
          idx >= this.oldestIndexInViewport && idx <= this.newestIndexInViewport
        );
      },
      isIdInViewport(id: MessageId<M>) {
        const index = idsToIndexes.get(id);
        if (index !== undefined) {
          return this.isIndexInViewport(index);
        }
        return false;
      },
      wasIndexSeen(index: number) {
        const idx = normalizeNegativeIndex(index, items.length);
        if (
          this.oldestSeenIndex !== undefined &&
          this.newestSeenIndex !== undefined
        ) {
          return idx >= this.oldestSeenIndex && idx <= this.newestSeenIndex;
        }
        return false;
      },
      wasIdSeen(id: MessageId<M>) {
        const index = idsToIndexes.get(id);
        if (index !== undefined) {
          return this.wasIndexSeen(index);
        }
        return false;
      },
      getIndexOffset(index: number) {
        const idx = normalizeNegativeIndex(index, items.length);
        return virtualizerHandle.current?.getItemOffset(idx);
      },
      getIdOffset(id: MessageId<M>) {
        const index = idsToIndexes.get(id);
        if (index !== undefined) {
          return this.getIndexOffset(index);
        }
      },
      getIndexSize(index: number) {
        const idx = normalizeNegativeIndex(index, items.length);
        return virtualizerHandle.current?.getItemSize(idx);
      },
      getIdSize(id: MessageId<M>) {
        const index = idsToIndexes.get(id);
        if (index !== undefined) {
          return this.getIndexSize(index);
        }
      },
      scrollToOffset(offset: number) {
        if (startScroll(Math.min(getMaxOffset(), Math.max(0, offset)))) {
          virtualizerHandle.current?.scrollTo(offset);
        }
      },
      scrollToIndex(index: number, opts: ScrollToIndexOpts) {
        scrollIndex(normalizeNegativeIndex(index, items.length), opts);
      },
      scrollToId(id: MessageId<M>, opts: ScrollToIndexOpts) {
        const index = idsToIndexes.get(id);
        if (index !== undefined) {
          this.scrollToIndex(index, opts);
        }
      },
      scrollBy(offset: number) {
        this.scrollToOffset((scrollerElement.current?.scrollTop ?? 0) + offset);
      },
      scrollToTop(opts?: ScrollToIndexOpts) {
        this.scrollToIndex(0, opts);
      },
      scrollToBottom(opts?: ScrollToIndexOpts) {
        const scroller = scrollerElement.current;
        // With room under the messages, the bottom is the end of the room:
        // a scroll to the last message would move the list up.
        if (pinRoom.current > 0 && scroller) {
          if (!startScroll(getMaxOffset())) {
            return;
          }
          scroller.scrollTo({
            top: scroller.scrollHeight,
            behavior: opts?.smooth && measured.current ? 'smooth' : 'auto',
          });
        } else if (
          !scrollIndex(normalizeNegativeIndex(-1, items.length), opts)
        ) {
          return;
        }
        bottomRetries.current = MAX_BOTTOM_RETRIES;
      },
      pin(id: M['id'], opts?: PinOpts) {
        bottomRetries.current = 0;
        pinById(id, opts);
      },
      unpin,
    };
  }, [
    atTop,
    atBottom,
    getHeldKey,
    keysToIndexes,
    pinById,
    unpin,
    pinRoom,
    startScroll,
    getItemTarget,
    getMaxOffset,
    idsToIndexes,
    indexesToIds,
    items.length,
    newestSeenId,
    newestSeenIndex,
    oldestSeenId,
    oldestSeenIndex,
  ]);

  useImperativeHandle<ChatViewerHandle<M>, ChatViewerHandle<M>>(
    handle,
    () => handlers,
    [handlers],
  );

  const vListStyle = useMemo<CSSProperties>(
    () => ({
      overflowY: 'auto',
      contain: 'strict',
      width: '100%',
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      /*
      overscroll-behavior: contain is needed here to prevent scrolling
      the whole page when the user scrolls to the top or bottom of the chat.
      MDN: https://developer.mozilla.org/en-US/docs/Web/CSS/overscroll-behavior
     */
      overscrollBehavior: 'contain',
      /*
      overflow-x: hidden is required here, to prevent scroll wobbling with animated messages.
      Issue: https://github.com/inokawa/virtua/pull/485
     */
      overflowX: 'hidden',
      ...scrollerStyle,
    }),
    [scrollerStyle],
  );

  useEffect(() => {
    if (atTop) {
      onAtTop?.(handlers);
    }
  }, [handlers, atTop, onAtTop]);

  useEffect(() => {
    if (atBottom) {
      onAtBottom?.(handlers);
    }
  }, [handlers, atBottom, onAtBottom]);

  useEffect(
    () => void onPrefixDisplay?.(handlers, prefixDisplayed),
    [handlers, onPrefixDisplay, prefixDisplayed],
  );

  useEffect(
    () => void onSuffixDisplay(handlers, suffixDisplayed),
    [handlers, onSuffixDisplay, suffixDisplayed],
  );

  useEffect(() => {
    if (older.length) {
      onOlderMessages?.(handlers, older);
    }
  }, [handlers, older, onOlderMessages]);

  useEffect(() => {
    if (newer.length) {
      onNewerMessages?.(handlers, newer);
    }
  }, [handlers, newer, onNewerMessages]);

  const setScrollerElement = useCallback(
    (element: HTMLDivElement | null) => {
      scrollerElement.current = element;
      if (typeof scrollerRef === 'function') {
        scrollerRef(element);
      } else if (scrollerRef) {
        scrollerRef.current = element;
      }
    },
    [scrollerRef],
  );

  /*
    The content can change its size without a change of the messages list:
    a streamed message grows, an image loads, a message expands.
    The virtualizer sets the size of its container (the element before the pin spacer)
    after it measured the items, so we observe that container.
  */
  const contentResize = useRef({ handlers, onContentResize });
  const syncPin = useRef(pinned.sync);
  useEffect(() => {
    contentResize.current = { handlers, onContentResize };
    syncPin.current = pinned.sync;
    releasePin.current = () =>
      onUnpin(
        Object.create(handlers, {
          pinnedId: { value: undefined, enumerable: true },
        }) as ChatViewerHandle<M>,
      );
  }, [handlers, onContentResize, onUnpin, pinned.sync]);

  useEffect(() => {
    const scroller = scrollerElement.current;
    const content = spacerElement.current?.previousElementSibling;
    if (!scroller || !content || typeof ResizeObserver === 'undefined') {
      return;
    }
    let size: number | undefined;
    const observer = new ResizeObserver(() => {
      measured.current = true;
      // The room under a pinned message follows the content before the browser paints.
      syncPin.current();
      const nextSize = virtualizerHandle.current?.scrollSize;
      const resized = size !== undefined && nextSize !== size;
      size = nextSize;
      if (resized) {
        const { handlers, onContentResize } = contentResize.current;
        const atBottom =
          bottomSize.current === null
            ? handlers.atBottom
            : bottomSize.current !== undefined;
        // Same handle (its getters included), with `atBottom` from before the change.
        onContentResize(
          Object.create(handlers, {
            atBottom: { value: atBottom, enumerable: true },
          }) as ChatViewerHandle<M>,
        );
      }
    });
    observer.observe(content);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, []);

  // The user took over: the list stays where they put it.
  useEffect(() => {
    const scroller = scrollerElement.current;
    if (!scroller) {
      return;
    }
    const stop = () => {
      bottomRetries.current = 0;
    };
    USER_SCROLL_EVENTS.forEach(type =>
      scroller.addEventListener(type, stop, { passive: true }),
    );
    return () =>
      USER_SCROLL_EVENTS.forEach(type =>
        scroller.removeEventListener(type, stop),
      );
  }, []);

  /*
    A scroll to the bottom can end above it: sizes that change while a smooth scroll runs
    stop the scroll, and its target was the bottom at the time it started.
  */
  const handleScrollEnd = useCallback(() => {
    const virtualizer = virtualizerHandle.current;
    const retries = bottomRetries.current;
    if (retries > 0 && virtualizer) {
      const atEnd = isAtBottom(
        virtualizer.scrollOffset,
        virtualizer.scrollSize + pinRoom.current,
        virtualizer.viewportSize,
      );
      if (atEnd) {
        bottomRetries.current = 0;
      } else {
        // The real scroll size: the offsets of items that are not measured yet are estimates.
        const scroller = scrollerElement.current;
        if (scroller) {
          scroller.scrollTop = scroller.scrollHeight;
        }
        bottomRetries.current = retries - 1;
      }
    }
    void onScrollEnd?.();
  }, [onScrollEnd, pinRoom]);

  const handleScroll = useCallback(
    (offset: number) => {
      void onScroll?.(offset);

      if (virtualizerHandle.current) {
        const { viewportSize } = virtualizerHandle.current;
        // The room under a pinned message is part of the scrollable content.
        const scrollSize =
          virtualizerHandle.current.scrollSize + pinRoom.current;

        setAtTop(isAtTop(offset));
        setAtBottom(isAtBottom(offset, scrollSize, viewportSize));

        if (isAtBottom(offset, scrollSize, viewportSize)) {
          bottomSize.current = scrollSize;
        } else if (
          typeof bottomSize.current !== 'number' ||
          !isAtBottom(offset, bottomSize.current, viewportSize)
        ) {
          bottomSize.current = undefined;
        }

        const historyEndReached = offset < historyEndOffset;
        const viewportHasSize = viewportSize > 0;
        const historyIsScrollable =
          viewportHasSize && viewportSize < scrollSize;

        if (!atBottom && historyIsScrollable && historyEndReached) {
          void onHistoryEndReached?.(handlers);
        }
      }

      void trackSeen();
    },
    [
      onScroll,
      trackSeen,
      atBottom,
      historyEndOffset,
      onHistoryEndReached,
      handlers,
      pinRoom,
    ],
  );

  return (
    <div style={style} className={className}>
      <div
        ref={setScrollerElement}
        className={scrollerClassName}
        style={vListStyle}
        onWheel={onWheel}
        onKeyDown={onKeyDown}
      >
        {reverse ? <div style={{ flexGrow: 1 }} /> : null}
        <Virtualizer
          ref={virtualizerHandle}
          shift={shift}
          bufferSize={bufferSize ?? overscan}
          keepMounted={keepMounted}
          ssrCount={ssrCount}
          onScroll={handleScroll}
          onScrollEnd={handleScrollEnd}
        >
          {items.map(({ key, element }) => (
            <Fragment key={key}>{element}</Fragment>
          ))}
        </Virtualizer>
        <div ref={spacerElement} aria-hidden="true" style={PIN_SPACER_STYLE} />
      </div>
    </div>
  );
}

/**
 * ChatViewer component that implements a virtualized chat viewer.
 * It supports features like prefix and suffix rendering,
 * scrolling to specific messages, and tracking seen messages.
 *
 * @typeParam M - Type of messages, which must extend {@link IdentifiableMessage}. It can be any type that has an `id` property for unique identifying messages.
 * @param {object} props - {@link ChatViewerProps} properties for the component and `ref` that will expose {@link ChatViewerHandle}'s methods.
 *
 * @inlineType ChatViewerPropsWithRef
 */
export const ChatViewer = memo(forwardRef(ChatViewerWithRef)) as <
  M extends IdentifiableMessage,
>(
  props: ChatViewerPropsWithRef<M>,
) => ReactElement;
