import { act } from 'react';
import { describe, expect, it } from 'vitest';

import { flushFrames, makeMessages, renderChat } from './utils/test-utils';

const SCROLL_HEIGHT = 400;
/** The virtualizer reports the end of a scroll after this long without scroll events. */
const SCROLL_END_MS = 200;

const scroller = () => document.querySelector<HTMLElement>('.scroller')!;

const wait = (ms: number) =>
  act(() => new Promise<void>(resolve => setTimeout(resolve, ms)));

async function renderAtBottom() {
  const { ref } = await renderChat({
    messages: makeMessages(10),
    scrollerClassName: 'scroller',
  });
  Object.defineProperty(scroller(), 'scrollHeight', { value: SCROLL_HEIGHT });
  await act(async () => ref.current?.scrollToBottom({ smooth: true }));
  await flushFrames();
  return ref;
}

describe('scrollToBottom', () => {
  it('goes on to the bottom when the scroll ends above it', async () => {
    await renderAtBottom();

    // Sizes that change during a smooth scroll stop it on the way.
    await act(async () => {
      scroller().scrollTop = 50;
    });
    await wait(SCROLL_END_MS);

    expect(scroller().scrollTop).toBe(SCROLL_HEIGHT);
  });

  it('leaves the list where the user scrolled it', async () => {
    await renderAtBottom();

    await act(async () => {
      scroller().dispatchEvent(new Event('wheel'));
      scroller().scrollTop = 50;
    });
    await wait(SCROLL_END_MS);

    expect(scroller().scrollTop).toBe(50);
  });

  it('leaves the list at the item of a later scroll', async () => {
    const ref = await renderAtBottom();

    await act(async () => ref.current?.scrollToIndex(2, { align: 'start' }));
    await flushFrames();
    const top = scroller().scrollTop;
    await wait(SCROLL_END_MS);

    expect(scroller().scrollTop).toBe(top);
    expect(top).toBeLessThan(SCROLL_HEIGHT);
  });
});
