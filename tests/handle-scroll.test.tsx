import { describe, expect, it, vi } from 'vitest';

import {
  VIEWPORT_HEIGHT,
  flushFrames,
  makeMessages,
  renderChat,
} from './utils/test-utils';

const MESSAGE_HEIGHT = 32;

const scroller = () => document.querySelector<HTMLElement>('.scroller')!;
const room = () =>
  Number.parseFloat((scroller().lastElementChild as HTMLElement).style.height);

describe('scrolls through the handle', () => {
  it('start no scroll when the list is there already', async () => {
    // Three messages fit the viewport: there is nothing to scroll.
    const { ref } = await renderChat({
      messages: makeMessages(3),
      scrollerClassName: 'scroller',
    });
    await flushFrames();
    const onScroll = vi.fn();
    scroller().addEventListener('scroll', onScroll);

    ref.current?.scrollToBottom({ smooth: true });
    ref.current?.scrollToIndex(-1, { align: 'end', smooth: true });
    ref.current?.scrollToOffset(0);
    await flushFrames();

    expect(onScroll).not.toHaveBeenCalled();
  });

  it('let go of a pinned message and keep its room', async () => {
    const onUnpin = vi.fn();
    const { ref } = await renderChat({
      messages: makeMessages(10),
      scrollerClassName: 'scroller',
      pinnedId: 'message-9',
      onUnpin,
    });
    await flushFrames(6);
    expect(ref.current?.pinnedId).toBe('message-9');

    ref.current?.scrollToId('message-2', { align: 'start' });
    await flushFrames();

    expect(onUnpin).toHaveBeenCalledTimes(1);
    expect(ref.current?.pinnedId).toBeUndefined();
    expect(scroller().scrollTop).toBe(2 * MESSAGE_HEIGHT);
    expect(room()).toBe(VIEWPORT_HEIGHT - MESSAGE_HEIGHT);
  });

  it('scrollToBottom lets go of a pinned message too', async () => {
    const onUnpin = vi.fn();
    const { ref } = await renderChat({
      messages: makeMessages(10),
      scrollerClassName: 'scroller',
      pinnedId: 'message-8',
      onUnpin,
    });
    await flushFrames(6);

    ref.current?.scrollToBottom();
    await flushFrames();

    expect(onUnpin).toHaveBeenCalledTimes(1);
    expect(ref.current?.pinnedId).toBeUndefined();
  });
});

describe('a cleared pinnedId', () => {
  it('lets go of the pin and drops the room', async () => {
    const onUnpin = vi.fn();
    const { ref, rerender } = await renderChat({
      messages: makeMessages(10),
      scrollerClassName: 'scroller',
      pinnedId: 'message-9',
      onUnpin,
    });
    await flushFrames(6);
    expect(room()).toBe(VIEWPORT_HEIGHT - MESSAGE_HEIGHT);

    await rerender({ pinnedId: undefined });
    await flushFrames();

    expect(onUnpin).toHaveBeenCalledTimes(1);
    expect(ref.current?.pinnedId).toBeUndefined();
    expect(room()).toBe(0);
  });
});
