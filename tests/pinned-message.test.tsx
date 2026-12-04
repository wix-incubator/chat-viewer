import { describe, expect, it, vi } from 'vitest';

import {
  followAtBottom,
  followEveryMessage,
  followMessagesAtBottom,
  followSuffixAtBottom,
  pinMessagesBy,
} from '../lib';
import { getPinRoom } from '../lib/utils';
import {
  type TestMessage,
  VIEWPORT_HEIGHT,
  createChatHandle,
  flushFrames,
  makeMessages,
  renderChat,
} from './utils/test-utils';

const MESSAGE_HEIGHT = 32;

const scroller = () => document.querySelector<HTMLElement>('.scroller')!;
const room = () =>
  Number.parseFloat((scroller().lastElementChild as HTMLElement).style.height);

const tallLast = (messages: TestMessage[], height: number) => ({
  messages,
  renderMessage: (message: TestMessage) => (
    <div
      data-testid="message"
      data-message-id={message.id}
      style={{
        height: message.id === messages.at(-1)?.id ? height : MESSAGE_HEIGHT,
      }}
    >
      {message.content}
    </div>
  ),
});

describe('getPinRoom', () => {
  it('is what the viewport has left under the pinned position', () => {
    expect(getPinRoom(288, 120, 320)).toBe(88);
  });

  it('is 0 when the content after the message fills the viewport', () => {
    expect(getPinRoom(288, 120, 408)).toBe(0);
    expect(getPinRoom(288, 120, 1000)).toBe(0);
  });
});

describe('pinned message', () => {
  const messages = makeMessages(10);
  const lastId = 'message-9';
  const lastTop = 9 * MESSAGE_HEIGHT;

  it('scrolls the message to the top and leaves room under it', async () => {
    const { ref } = await renderChat({
      messages,
      scrollerClassName: 'scroller',
      pinnedId: lastId,
      pinOpts: { offset: 8 },
    });
    await flushFrames(6);

    expect(ref.current?.pinnedId).toBe(lastId);
    expect(scroller().scrollTop).toBe(lastTop - 8);
    expect(room()).toBe(
      lastTop - 8 + VIEWPORT_HEIGHT - messages.length * MESSAGE_HEIGHT,
    );
  });

  it('gives the room to the content that grows under the message', async () => {
    const { rerender } = await renderChat({
      ...tallLast(messages, MESSAGE_HEIGHT),
      scrollerClassName: 'scroller',
      pinnedId: lastId,
    });
    await flushFrames(6);
    expect(room()).toBe(VIEWPORT_HEIGHT - MESSAGE_HEIGHT);

    await rerender(tallLast(messages, 100));
    await flushFrames();

    expect(room()).toBe(VIEWPORT_HEIGHT - 100);
    expect(scroller().scrollTop).toBe(lastTop);

    await rerender(tallLast(messages, 400));
    await flushFrames();

    expect(room()).toBe(0);
    expect(scroller().scrollTop).toBe(lastTop);
  });

  it('lets go on user input and reports it', async () => {
    const onUnpin = vi.fn();
    const { ref } = await renderChat({
      messages,
      scrollerClassName: 'scroller',
      pinnedId: lastId,
      onUnpin,
    });
    await flushFrames(6);

    scroller().dispatchEvent(new Event('wheel'));
    await flushFrames();

    expect(onUnpin).toHaveBeenCalledTimes(1);
    expect(ref.current?.pinnedId).toBeUndefined();
    // The room stays, so the list does not jump.
    expect(room()).toBe(VIEWPORT_HEIGHT - MESSAGE_HEIGHT);
  });

  it('pins and lets go through the handle', async () => {
    const { ref } = await renderChat({
      messages,
      scrollerClassName: 'scroller',
    });
    await flushFrames();
    expect(room()).toBe(0);

    ref.current?.pin('message-8');
    await flushFrames(6);

    expect(ref.current?.pinnedId).toBe('message-8');
    expect(scroller().scrollTop).toBe(8 * MESSAGE_HEIGHT);

    ref.current?.unpin();
    await flushFrames();

    expect(ref.current?.pinnedId).toBeUndefined();
  });

  it('stays pinned when the message gets a new id with the same key', async () => {
    type Keyed = TestMessage & { clientId?: string };
    const history = makeMessages(9);
    const optimistic: Keyed = {
      id: 'optimistic',
      clientId: 'client-1',
      role: 'user',
      content: 'Question',
    };
    const { ref, rerender } = await renderChat({
      messages: [...history, optimistic],
      scrollerClassName: 'scroller',
      getKey: (message: Keyed) => message.clientId ?? message.id,
      pinnedId: 'optimistic',
    });
    await flushFrames(6);
    const top = scroller().scrollTop;

    await rerender({
      messages: [...history, { ...optimistic, id: 'saved' }],
      pinnedId: 'saved',
    });
    await flushFrames();

    expect(ref.current?.pinnedId).toBe('saved');
    expect(scroller().scrollTop).toBe(top);
    expect(room()).toBe(VIEWPORT_HEIGHT - MESSAGE_HEIGHT);
  });

  it('pins with alignment="bottom" too', async () => {
    const { ref } = await renderChat({
      messages,
      alignment: 'bottom',
      scrollerClassName: 'scroller',
      pinnedId: lastId,
    });
    await flushFrames(6);

    expect(ref.current?.pinnedId).toBe(lastId);
    expect(scroller().scrollTop).toBe(lastTop);
  });
});

describe('follow strategies with a pinned message', () => {
  const pinnedHandle = () => {
    const chat = createChatHandle(true);
    (chat as { pinnedId?: string }).pinnedId = 'message-1';
    return chat;
  };

  it('do not scroll the chat to the bottom', async () => {
    const chat = pinnedHandle();
    const message = makeMessages(1);

    followAtBottom<TestMessage>()(chat);
    followMessagesAtBottom<TestMessage>()(chat, message);
    followEveryMessage<TestMessage>()(chat, message);
    followSuffixAtBottom<TestMessage>()(chat, true);
    await flushFrames();

    expect(chat.scrollToBottom).not.toHaveBeenCalled();
  });

  it('pinMessagesBy pins the last matching message and follows the others', async () => {
    const pin = vi.fn();
    const chat = Object.assign(createChatHandle(true), { pin });
    const strategy = pinMessagesBy<TestMessage>(
      message => message.role === 'user',
      { offset: 12 },
    );
    const [user, assistant] = makeMessages(2);

    strategy(chat, [user, assistant]);
    await flushFrames();

    expect(pin).toHaveBeenCalledWith(user.id, { offset: 12 });
    expect(chat.scrollToBottom).not.toHaveBeenCalled();

    strategy(chat, [assistant]);
    await flushFrames();

    expect(chat.scrollToBottom).toHaveBeenCalledWith({ align: 'end' });
  });
});
