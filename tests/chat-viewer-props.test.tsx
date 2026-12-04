import { createRef } from 'react';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { followAtBottom } from '../lib';
import {
  type TestMessage,
  createChatHandle,
  flushFrames,
  makeMessages,
  renderChat,
} from './utils/test-utils';

type KeyedMessage = TestMessage & { clientId?: string };

const messageElement = (id: string) =>
  screen
    .getAllByTestId('message')
    .find(element => element.dataset.messageId === id);

describe('scrollerRef', () => {
  it('gives the scrollable container to an object ref and a callback ref', async () => {
    const objectRef = createRef<HTMLDivElement>();
    const { rerender } = await renderChat({
      messages: makeMessages(3),
      scrollerClassName: 'scroller',
      scrollerRef: objectRef,
    });

    const scroller = objectRef.current;
    expect(scroller?.className).toBe('scroller');

    const callbackRef = vi.fn();
    await rerender({ scrollerRef: callbackRef });

    expect(callbackRef).toHaveBeenLastCalledWith(scroller);
  });
});

describe('getKey', () => {
  const optimistic: KeyedMessage = {
    id: 'optimistic-1',
    clientId: 'client-1',
    role: 'user',
    content: 'Sent message',
  };
  const saved: KeyedMessage = { ...optimistic, id: 'server-1' };
  const history = makeMessages(2);

  it('keeps the element of a message that changes its id', async () => {
    const onNewerMessages = vi.fn();
    const { rerender } = await renderChat({
      messages: [...history, optimistic],
      getKey: (message: KeyedMessage) => message.clientId ?? message.id,
      onNewerMessages,
    });
    const before = messageElement('optimistic-1');
    onNewerMessages.mockClear();

    await rerender({ messages: [...history, saved] });

    expect(messageElement('server-1')).toBe(before);
    expect(onNewerMessages).not.toHaveBeenCalled();
  });

  it('without it, a changed id is a new message with a new element', async () => {
    const onNewerMessages = vi.fn();
    const { rerender } = await renderChat({
      messages: [...history, optimistic],
      onNewerMessages,
    });
    const before = messageElement('optimistic-1');
    onNewerMessages.mockClear();

    await rerender({ messages: [...history, saved] });

    expect(messageElement('server-1')).not.toBe(before);
    expect(onNewerMessages).toHaveBeenLastCalledWith(expect.anything(), [
      saved,
    ]);
  });
});

describe('onContentResize', () => {
  const grow = (messages: TestMessage[], height: number) => ({
    messages,
    renderMessage: (message: TestMessage) => (
      <div
        data-testid="message"
        data-message-id={message.id}
        style={{ height: message.id === 'message-2' ? height : 32 }}
      >
        {message.content}
      </div>
    ),
  });

  it('fires when a message grows, and not when nothing changes', async () => {
    const messages = makeMessages(3);
    const onContentResize = vi.fn();
    const { rerender } = await renderChat({
      ...grow(messages, 32),
      onContentResize,
    });
    await flushFrames();
    onContentResize.mockClear();

    await flushFrames();
    expect(onContentResize).not.toHaveBeenCalled();

    await rerender(grow(messages, 200));
    await flushFrames();

    expect(onContentResize).toHaveBeenCalled();
  });

  it('with followAtBottom keeps a chat that was at the bottom at the bottom', async () => {
    const atBottom = createChatHandle(true);
    const scrolledUp = createChatHandle(false);

    followAtBottom<TestMessage>()(atBottom);
    followAtBottom<TestMessage>()(scrolledUp);
    await flushFrames();

    expect(atBottom.scrollToBottom).toHaveBeenCalledWith({ align: 'end' });
    expect(scrolledUp.scrollToBottom).not.toHaveBeenCalled();
  });
});
