import type {
  PinOpts,
  ScrollToItemOpts,
  ChatCallback,
  ChatViewerHandle,
  IdentifiableMessage,
  OnAffixCallback,
  OnMessagesCallback,
} from './types';
import { stabilizeAtBottom } from './utils';

/**
 * Options for scrolling to a specific index or message in the chat viewer.
 */
const DEFAULT_SCROLL_OPTS: ScrollToItemOpts = { align: 'end' };

/**
 * A follower scrolls a frame after it decided to: a message pinned meanwhile keeps the list.
 * A scroll through the handle would let go of it.
 */
const scrollUnlessPinned = <M extends IdentifiableMessage>(
  chat: ChatViewerHandle<M>,
  opts: ScrollToItemOpts,
) => {
  if (chat.pinnedId === undefined) {
    chat.scrollToBottom(opts);
  }
};

/**
 * A helper function that creates a callback to scroll to the bottom of the chat viewer when the chat is at the bottom.
 * It can be used to scroll to the new messages or to the suffix when it is visible.
 * It returns a generic {@link ChatCallback} that can be used with the chat viewer.
 *
 * @param opts - {@link ScrollToItemOpts} options for controlling the scroll behavior
 * @returns {ChatCallback<M>} A callback that performs the scroll action.
 */
export function followAtBottom<M extends IdentifiableMessage>(
  opts: ScrollToItemOpts = DEFAULT_SCROLL_OPTS,
): ChatCallback<M> {
  return chat => {
    if (chat.atBottom && chat.pinnedId === undefined) {
      return requestAnimationFrame(() => scrollUnlessPinned(chat, opts));
    }
  };
}

/**
 * A helper function that creates a callback to scroll to the bottom of the chat viewer.
 * It returns a generic {@link ChatCallback} that can be used with the chat viewer.
 *
 * This function handles layout shifts that may occur after scrolling (e.g., when content
 * like delimiters is rendered asynchronously). It monitors scrollSize changes and re-scrolls
 * until the content stabilizes, ensuring the bottom remains visible.
 *
 * @param opts - {@link ScrollToItemOpts} options for controlling the scroll behavior
 * @returns {ChatCallback<M>} A callback that performs the scroll action.
 */
export function followAlways<M extends IdentifiableMessage>(
  opts: ScrollToItemOpts = DEFAULT_SCROLL_OPTS,
): ChatCallback<M> {
  return chat => stabilizeAtBottom(chat, opts);
}

/**
 * Performs a scroll to the bottom of the chat viewer when a new message is added.
 * It returns a generic {@link OnMessagesCallback} that can be used with the chat viewer.
 *
 * This function handles layout shifts that may occur after scrolling (e.g., when content
 * like delimiters is rendered asynchronously). It monitors scrollSize changes and re-scrolls
 * until the content stabilizes, ensuring the bottom remains visible.
 *
 * @example
 * ```tsx
 * <ChatViewer
 *   messages={messages}
 *   renderMessage={renderMessage}
 *   onNewerMessages={followEveryMessage({ smooth: true })}
 * />
 * ```
 *
 * @param opts - {@link ScrollToItemOpts} options for controlling the scroll behavior
 * @returns {OnMessagesCallback<M>} A callback that performs the scroll action.
 */
export function followEveryMessage<M extends IdentifiableMessage>(
  opts: ScrollToItemOpts = DEFAULT_SCROLL_OPTS,
): OnMessagesCallback<M> {
  return chat => stabilizeAtBottom(chat, opts);
}

/**
 * Performs a scroll to the bottom of the chat viewer when the chat is at the bottom.
 * It returns a generic {@link OnMessagesCallback} that can be used with the chat viewer.
 * Typical behavior of the chat apps is to scroll to the bottom when a new message arrives, but only if the user is already at the bottom of the chat.
 * It will not scroll if the user has scrolled up to view older messages.
 *
 * @example
 * ```tsx
 * <ChatViewer
 *   messages={messages}
 *   renderMessage={renderMessage}
 *   onNewerMessages={followMessagesAtBottom()}
 * />
 * ```
 *
 * @param opts - {@link ScrollToItemOpts} options for controlling the scroll behavior
 * @returns {OnMessagesCallback<M>} A callback that performs the scroll action.
 */
export function followMessagesAtBottom<M extends IdentifiableMessage>(
  opts: ScrollToItemOpts = DEFAULT_SCROLL_OPTS,
): OnMessagesCallback<M> {
  return chat => {
    if (chat.atBottom && chat.pinnedId === undefined) {
      return requestAnimationFrame(() => scrollUnlessPinned(chat, opts));
    }
  };
}

/**
 * Performs a scroll to the bottom of the chat when a message matches the provided condition.
 * This is useful for following specific messages that meet a certain criteria, such as mentions or keywords.
 * Typical behavior of the chat apps is to scroll to the bottom when a new message arrives, but only if the user is already at the bottom of the chat.
 * When user scrolls up to view older messages, it will not scroll automatically.
 * When browsing messages history chat apps usually scroll to the bottom only when user sends a new message.
 *
 * @example
 * ```tsx
 * <ChatViewer
 *   messages={messages}
 *   renderMessage={renderMessage}
 *   onNewerMessages={followMessagesBy(
 *     message => message.type === 'mention'
 *   )}
 * />
 * ```
 *
 * @param shouldFollow - A function that determines if any of the received messages should trigger a scroll action.
 * @param opts - {@link ScrollToItemOpts} options for controlling the scroll behavior
 * @returns {OnMessagesCallback<M>} A callback that performs the scroll action.
 */
export function followMessagesBy<M extends IdentifiableMessage>(
  shouldFollow: (message: M) => boolean,
  opts: ScrollToItemOpts = DEFAULT_SCROLL_OPTS,
): OnMessagesCallback<M> {
  return (chat, newMessages) => {
    if (newMessages.some(shouldFollow)) {
      return stabilizeAtBottom(chat, opts);
    }
    return followMessagesAtBottom<M>(opts)(chat, newMessages);
  };
}

/**
 * This is typically used to scroll to the bottom of the chat when the suffix is visible.
 * For example, when suffix is a typing indicator and it appears when someone is typing a message.
 *
 * @param opts - {@link ScrollToItemOpts} options for controlling the scroll behavior
 * @returns {OnAffixCallback<M>} A callback that performs the scroll action when the suffix is visible.
 */
export function followSuffixAtBottom<M extends IdentifiableMessage>(
  opts: ScrollToItemOpts = DEFAULT_SCROLL_OPTS,
): OnAffixCallback<M> {
  return (chat, suffixVisible) => {
    if (suffixVisible && chat.atBottom && chat.pinnedId === undefined) {
      return requestAnimationFrame(() => scrollUnlessPinned(chat, opts));
    }
  };
}

/**
 * Pins a new message that matches the condition to the top of the viewport and leaves room under it.
 * The content that comes after the message fills the room, so it does not move the list.
 * This is the typical behavior of AI chat apps: the question of the user goes to the top,
 * and the streamed answer grows under it.
 * Other new messages scroll the chat to the bottom when the chat is at the bottom.
 * While a message is pinned, the follow strategies do not scroll the chat.
 *
 * @example
 * ```tsx
 * <ChatViewer
 *   messages={messages}
 *   renderMessage={renderMessage}
 *   onNewerMessages={pinMessagesBy(message => message.role === 'user', {
 *     offset: 12,
 *     smooth: true,
 *   })}
 * />
 * ```
 *
 * @param shouldPin - A function that determines if a received message is pinned. The last one that matches is pinned.
 * @param pinOpts - {@link PinOpts} options for the pinned message
 * @param opts - {@link ScrollToItemOpts} options for the scroll to the other messages
 * @returns {OnMessagesCallback<M>} A callback that performs the pin or the scroll action.
 */
export function pinMessagesBy<M extends IdentifiableMessage>(
  shouldPin: (message: M) => boolean,
  pinOpts?: PinOpts,
  opts: ScrollToItemOpts = DEFAULT_SCROLL_OPTS,
): OnMessagesCallback<M> {
  return (chat, newMessages) => {
    const pinned = newMessages.filter(shouldPin);
    const message = pinned[pinned.length - 1];
    if (message) {
      return chat.pin(message.id, pinOpts);
    }
    return followMessagesAtBottom<M>(opts)(chat, newMessages);
  };
}
