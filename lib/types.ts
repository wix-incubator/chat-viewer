import type {
  CSSProperties,
  KeyboardEventHandler,
  ReactElement,
  ReactNode,
  Ref,
  WheelEventHandler,
} from 'react';

import type {
  ScrollToIndexOpts as VirtuaScrollToIndexOpts,
  VirtualizerHandle,
  VirtualizerProps,
} from 'virtua';
import type { PREFIX_ID, SUFFIX_ID } from './const';

/**
 * A special PrefixId type that represents the ID for the prefix element in the chat viewer.
 */
export type PrefixId = typeof PREFIX_ID;

/**
 * A special SuffixId type that represents the ID for the suffix element in the chat viewer.
 */
export type SuffixId = typeof SUFFIX_ID;

/**
 * AffixId type that can be either a {@link PrefixId} or {@link SuffixId}.
 * Used to identify special affix elements in the chat viewer.
 */
export type AffixId = PrefixId | SuffixId;

/**
 * ChatAlignment type that can be either 'top' or 'bottom'.
 * Determines whether new messages appear at the top or bottom of the chat viewer.
 */
export type ChatAlignment = 'top' | 'bottom';

/**
 * IdentifiableMessage type that must have an `id` property.
 * This is the base type for messages used in the chat viewer.
 *
 * This library relies on the `id` property to uniquely identify messages.
 */
export type IdentifiableMessage = { id: string | number };

/**
 * MessageId type for IDs from the `messages` array.
 */
export type MessageId<M extends IdentifiableMessage = IdentifiableMessage> =
  M['id'];

/**
 * General callback that receives a {@link ChatViewerHandle} instance.
 */
export type ChatCallback<M extends IdentifiableMessage = IdentifiableMessage> =
  (handle: ChatViewerHandle<M>) => void;

/**
 * Callback fired when messages updated.
 * This library automatically tracks changes to the `messages` prop, so this callback will receive only new messages.
 * @param handle - {@link ChatViewerHandle} instance. Allows you to control the chat viewer.
 * @param messages - The current messages.
 */
export type OnMessagesCallback<
  M extends IdentifiableMessage = IdentifiableMessage,
> = (handle: ChatViewerHandle<M>, messages: M[]) => void;

/**
 * Callback fired when the {@link ChatViewerProps.prefix} or {@link ChatViewerProps.suffix} node is displayed in the viewport.
 * @param handle - {@link ChatViewerHandle} instance. Allows you to control the chat viewer.
 * @param isDisplayed - Whether the prefix or suffix is displayed.
 */
export type OnAffixCallback<
  M extends IdentifiableMessage = IdentifiableMessage,
> = (handle: ChatViewerHandle<M>, isDisplayed: boolean) => void;

/**
 * @interface
 *
 * Options for scrolling to a specific index or message in the chat viewer.
 *
 * @property align Alignment of the item. Can be:
 *   - `start`: Align the item to the start of the list.
 *   - `center`: Align the item to the center of the list.
 *   - `end`: Align the item to the end of the list.
 *   - `nearest`: If the item is already completely visible, don't scroll. Otherwise scroll until it becomes visible.
 *   Default: `"start"`.
 *
 * @property offset Additional offset from the scrolled position. Default: `0`.
 *
 * @property smooth If true, scrolling animates smoothly. Use with caution for performance. Default: `false`.
 *
 * @see https://github.com/inokawa/virtua#scrolltoindex
 */
export type ScrollToItemOpts = VirtuaScrollToIndexOpts;

/**
 * @interface
 *
 * Options for a pinned message.
 *
 * @property offset Space kept between the top of the viewport and the pinned message. Default: `0`.
 *
 * @property smooth If true, the scroll to the pinned message animates smoothly. Default: `false`.
 */
export type PinOpts = {
  offset?: number;
  smooth?: boolean;
};

/**
 * Props for the ChatViewer component.
 *
 * @typeParam M - The message type, which must extend {@link IdentifiableMessage}.
 */
export interface ChatViewerProps<
  M extends IdentifiableMessage = IdentifiableMessage,
> {
  /**
   * Style for the root element of the chat viewer.
   */
  style?: CSSProperties;
  /**
   * Class name for the root element of the chat viewer.
   */
  className?: string;
  /**
   * Style for the scrollable container.
   */
  scrollerStyle?: CSSProperties;
  /**
   * Class name for the scrollable container.
   */
  scrollerClassName?: string;
  /**
   * Ref to the scrollable container element.
   * Use it to measure the scroller or to listen to its DOM events.
   */
  scrollerRef?: Ref<HTMLDivElement>;

  /**
   * Alignment of the chat list. Determines whether new messages appear at the top or bottom.
   *
   * @defaultValue 'bottom'
   */
  alignment?: ChatAlignment;
  /**
   * Extra item space in pixels to render beyond the visible area (for virtualization performance).
   * Passed to Virtua's `bufferSize` prop when `bufferSize` is not set.
   *
   * @deprecated Use {@link bufferSize} instead.
   */
  overscan?: number;
  /**
   * Extra item space in pixels to render beyond the visible area (for virtualization performance).
   * Passed to Virtua's `bufferSize` prop.
   *
   * @see https://github.com/inokawa/virtua/blob/main/docs/react/interfaces/VirtualizerProps.md#buffersize
   */
  bufferSize?: VirtualizerProps['bufferSize'];
  /**
   * Number of items to render on the server for SSR. Passed to Virtua's `ssrCount` prop.
   *
   * @see https://github.com/inokawa/virtua/blob/main/docs/react/interfaces/VirtualizerProps.md#ssrcount
   */
  ssrCount?: VirtualizerProps['ssrCount'];

  /**
   * Indexes of messages to keep mounted even when out of view.
   * This allows you to preserve the state of messages that are not currently visible.
   */
  keepMountedIndexes?: number[];
  /**
   * {@link MessageId}s of messages to keep mounted even when out of view.
   */
  keepMountedIds?: MessageId<M>[];

  /**
   * Returns a stable key for a message. Use it when the `id` of a message can change,
   * for example when an optimistic message gets its id from the server.
   * A message that keeps its key keeps its rendered element and its state,
   * and it is not reported as a new message to {@link ChatViewerProps.onNewerMessages}
   * or {@link ChatViewerProps.onOlderMessages}.
   *
   * @param message - The message to get the key for.
   * @defaultValue The `id` of the message.
   */
  getKey?: (message: M) => string | number;

  /**
   * `id` of a message to keep at the top of the viewport, with room under it.
   * The content that comes after the message fills the room, so a streamed answer does not move the list.
   * The pin holds until the user scrolls away, the list is scrolled through the handle
   * ({@link ChatViewerHandle.scrollToId}, {@link ChatViewerHandle.scrollToBottom} and the like),
   * {@link ChatViewerHandle.unpin} is called, or this prop changes.
   * Set to `undefined`, it lets go of the pin and drops the room the content has not filled:
   * no content is coming for it. A pin let go of any other way keeps the room, so the list does not jump.
   * While the pin holds, the follow strategies do not scroll the chat.
   *
   * To pin new messages by a condition, use {@link pinMessagesBy} instead.
   */
  pinnedId?: M['id'];
  /**
   * {@link PinOpts} for {@link ChatViewerProps.pinnedId}.
   */
  pinOpts?: PinOpts;
  /**
   * Callback fired when the pin lets go of the list: the user scrolled away,
   * the list was scrolled through the handle, {@link ChatViewerHandle.unpin} was called,
   * or {@link ChatViewerProps.pinnedId} was cleared.
   *
   * @param handle - {@link ChatViewerHandle} instance. Allows you to control the chat viewer.
   */
  onUnpin?: ChatCallback<M>;

  /**
   * The array of messages to display in the chat viewer.
   */
  messages: M[];
  /**
   * Function to render a message.
   *
   * @param message - The message to render.
   * @returns A React element or null.
   */
  renderMessage: (
    message: M,
    index: number,
    messages: M[],
  ) => ReactElement | null;
  /**
   * React node to render before the message list (e.g., a header or history loader).
   * It can be conditionally displayed. When changed, it will trigger a {@link onPrefixDisplay} callback.
   *
   * @defaultValue null
   */
  prefix?: ReactNode;
  /**
   * React node to render after the message list (e.g., a footer or typing indicator).
   * It can be conditionally displayed. When changed, it will trigger a {@link onSuffixDisplay} callback.
   *
   * @defaultValue null
   */
  suffix?: ReactNode;

  /**
   * Callback fired when the user scrolls to the end of the history (top or bottom, depending on alignment).
   *
   * @param handle - {@link ChatViewerHandle} instance. Allows you to control the chat viewer.
   */
  onHistoryEndReached?: ChatCallback<M>;
  /**
   * Offset in pixels from the end of the history at which to trigger {@link onHistoryEndReached}.
   *
   * @defaultValue 10
   */
  historyEndOffset?: number;

  /**
   * Callback fired on scroll with the current scroll offset.
   *
   * @param offset - The current scroll offset.
   */
  onScroll?: (offset: number) => void;
  /**
   * Callback fired when scrolling ends.
   */
  onScrollEnd?: () => void;
  /**
   * Callback fired on wheel events in the scrollable container.
   */
  onWheel?: WheelEventHandler;
  /**
   * Callback fired on key down events in the scrollable container.
   */
  onKeyDown?: KeyboardEventHandler;
  /**
   * Callback fired when older messages are requested (e.g., user scrolls to the top).
   *
   * @param handle - {@link ChatViewerHandle} instance. Allows you to control the chat viewer.
   * @param messages - The current messages.
   */
  onOlderMessages?: OnMessagesCallback<M>;
  /**
   * Callback fired when newer messages are requested (e.g., user scrolls to the bottom).
   *
   * @example
   * You might want to use this callback with utility functions like {@link followEveryMessage}, {@link followMessagesAtBottom}, or {@link followMessagesBy} to automatically scroll to automatically follow new messages.
   *
   * ```tsx
   * <ChatViewer
   *   messages={messages}
   *   renderMessage={renderMessage}
   *   onNewerMessages={followMessagesAtBottom()}
   * />
   * ```
   *
   * @param handle - {@link ChatViewerHandle} instance. Allows you to control the chat viewer.
   * @param messages - The current messages.
   * @defaultValue {@link followMessagesAtBottom} - scrolls to the bottom when viewport is at the bottom of the history.
   */
  onNewerMessages?: OnMessagesCallback<M>;
  /**
   * Callback fired when the viewport reaches the top of the message list.
   *
   * @param handle - {@link ChatViewerHandle} instance. Allows you to control the chat viewer.
   */
  onAtTop?: ChatCallback<M>;
  /**
   * Callback fired when the viewport reaches the bottom of the message list.
   *
   * @param handle - {@link ChatViewerHandle} instance. Allows you to control the chat viewer.
   */
  onAtBottom?: ChatCallback<M>;
  /**
   * Callback fired when the prefix node is displayed in the viewport.
   *
   * @param handle - {@link ChatViewerHandle} instance. Allows you to control the chat viewer.
   * @param isDisplayed - Whether the prefix is displayed.
   */
  onPrefixDisplay?: OnAffixCallback<M>;
  /**
   * Callback fired when the suffix node is displayed in the viewport.
   *
   * @param handle - {@link ChatViewerHandle} instance. Allows you to control the chat viewer.
   * @param isDisplayed - Whether the suffix is displayed.
   * @defaultValue {@link followSuffixAtBottom} - scrolls to the bottom when viewport when suffix is displayed at the bottom of the history.
   */
  onSuffixDisplay?: OnAffixCallback<M>;
  /**
   * Callback fired when the size of the rendered content changes,
   * for example when a streamed message grows or an image loads.
   * {@link ChatViewerHandle.atBottom} still has the value from before the change,
   * so {@link followAtBottom} keeps the chat at the bottom while the content grows.
   *
   * @example
   * ```tsx
   * <ChatViewer
   *   messages={messages}
   *   renderMessage={renderMessage}
   *   onContentResize={followAtBottom()}
   * />
   * ```
   *
   * @param handle - {@link ChatViewerHandle} instance. Allows you to control the chat viewer.
   */
  onContentResize?: ChatCallback<M>;
}

/**
 * Props for the ChatViewer component with a forwarded ref.
 *
 * @internal
 */
export interface ChatViewerPropsWithRef<
  M extends IdentifiableMessage = IdentifiableMessage,
> extends ChatViewerProps<M> {
  /**
   * A React ref created by `useRef` hook. It will expose {@link ChatViewerHandle} instance for imperative control over the chat viewer.
   */
  ref: Ref<ChatViewerHandle<M>>;
}

export interface ChatViewerHandle<
  M extends IdentifiableMessage = IdentifiableMessage,
> {
  /**
   * Reference to the underlying Virtua handle, or null if not available.
   *
   * @see https://github.com/inokawa/virtua/blob/main/docs/react/interfaces/VirtualizerHandle.md
   */
  virtualizerHandle: VirtualizerHandle | null;
  /**
   * Reference to the underlying Virtua handle, or null if not available.
   *
   * @deprecated Use {@link virtualizerHandle} instead.
   * @see https://github.com/inokawa/virtua/blob/main/docs/react/interfaces/VirtualizerHandle.md
   */
  vListHandle: VirtualizerHandle | null;
  /**
   * Whether the viewport is currently at the top of the message list.
   * Use {@link ChatViewerProps#onAtTop} to be notified when the viewport reaches the top.
   */
  atTop: boolean;
  /**
   * Whether the viewport is currently at the bottom of the message list.
   * Use {@link ChatViewerProps#onAtBottom} to be notified when the viewport reaches the bottom.
   */
  atBottom: boolean;
  /**
   * `id` of the pinned message, while the pin holds the list on it.
   * See {@link ChatViewerProps.pinnedId}.
   */
  pinnedId: M['id'] | undefined;
  /**
   * Map of message IDs to their corresponding indexes in the list.
   */
  idsToIndexes: Map<MessageId<M>, number>;
  /**
   * Map of indexes to their corresponding message IDs.
   */
  indexesToIds: Map<number, MessageId<M>>;
  /**
   * Current scroll offset, or undefined if not available.
   */
  scrollOffset: number | undefined;
  /**
   * Total scrollable size, or undefined if not available.
   */
  scrollSize: number | undefined;
  /**
   * Size of the viewport, or undefined if not available.
   */
  viewportSize: number | undefined;
  /**
   * The {@link MessageId} of the newest message that has been seen, excluding prefix and suffix affixes.
   */
  newestSeenId: MessageId<M> | undefined;
  /**
   * The index of the newest message that has been seen, excluding prefix and suffix affixes.
   */
  newestSeenIndex: number | undefined;
  /**
   * The {@link MessageId} of the oldest message that has been seen, excluding prefix and suffix affixes.
   */
  oldestSeenId: MessageId<M> | undefined;
  /**
   * The index of the oldest message that has been seen, excluding prefix and suffix affixes.
   */
  oldestSeenIndex: number | undefined;
  /**
   * The index of the oldest item currently visible in the viewport.
   */
  oldestIndexInViewport: number;
  /**
   * The {@link MessageId} of the oldest message currently visible in the viewport, excluding prefix and suffix affixes.
   */
  oldestIdInViewport: MessageId<M> | undefined;
  /**
   * The index of the newest item currently visible in the viewport.
   */
  newestIndexInViewport: number;
  /**
   * The {@link MessageId} of the newest message currently visible in the viewport, excluding prefix and suffix affixes.
   */
  newestIdInViewport: MessageId<M> | undefined;

  /**
   * Returns true if the given index is currently visible in the viewport.
   * @param index - The index to check.
   */
  isIndexInViewport(index: number): boolean;
  /**
   * Returns true if the given message ID is currently visible in the viewport.
   * @param id - The {@link MessageId} to check.
   */
  isIdInViewport(id: MessageId<M>): boolean;
  /**
   * Returns true if the given index has ever been seen in the viewport.
   * @param index - The index to check.
   */
  wasIndexSeen: (index: number) => boolean;
  /**
   * Returns true if the given message ID has ever been seen in the viewport.
   * @param id - The {@link MessageId} to check.
   */
  wasIdSeen: (id: MessageId<M>) => boolean;
  /**
   * Returns the scroll offset for the given index, or undefined if not available.
   * @param index - The index to get the offset for.
   */
  getIndexOffset(index: number): number | undefined;
  /**
   * Returns the scroll offset for the given message ID, or undefined if not available.
   * @param id - The {@link MessageId} to get the offset for.
   */
  getIdOffset(id: MessageId<M>): number | undefined;
  /**
   * Returns the size of the item at the given index, or undefined if not available.
   * @param index - The index to get the size for.
   */
  getIndexSize(index: number): number | undefined;
  /**
   * Returns the size of the item with the given message ID, or undefined if not available.
   * @param id - The {@link MessageId} to get the size for.
   */
  getIdSize(id: MessageId<M>): number | undefined;
  /**
   * Scrolls to the specified offset.
   * Like the other scroll methods, it lets go of a pinned message, and does nothing
   * when the list is at that offset already.
   * @param offset - The scroll offset to scroll to.
   */
  scrollToOffset(offset: number): void;
  /**
   * Scrolls to the specified index. It lets go of a pinned message, and does nothing
   * when the list is there already.
   * @param index - The index to scroll to.
   * @param opts - Optional scroll options.
   */
  scrollToIndex(index: number, opts?: ScrollToItemOpts): void;
  /**
   * Scrolls to the item with the specified message ID.
   * @param id - The {@link MessageId} to scroll to.
   * @param opts - Optional scroll options.
   */
  scrollToId(id: MessageId<M>, opts?: ScrollToItemOpts): void;
  /**
   * Scrolls by the specified offset.
   * @param offset - The amount to scroll by.
   */
  scrollBy(offset: number): void;
  /**
   * Scrolls to the top of the messages list.
   * @param opts - Optional scroll options.
   */
  scrollToTop(opts?: ScrollToItemOpts): void;
  /**
   * Scrolls to the bottom of the messages list. It lets go of a pinned message.
   * @param opts - Optional scroll options.
   */
  scrollToBottom(opts?: ScrollToItemOpts): void;
  /**
   * Pins a message to the top of the viewport and leaves room under it.
   * See {@link ChatViewerProps.pinnedId}.
   * @param id - The {@link MessageId} of the message to pin.
   * @param opts - Optional {@link PinOpts}.
   */
  pin(id: M['id'], opts?: PinOpts): void;
  /**
   * Lets go of the pinned message. The room under it stays until the content fills it,
   * so the list does not jump.
   */
  unpin(): void;
}
