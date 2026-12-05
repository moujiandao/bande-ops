// @vitest-environment jsdom

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { SkuWidthHandle } from './sku-width-handle';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

it('tracks the captured pointer and clamps keyboard adjustments to the column limits', async () => {
  const mount = document.createElement('div');
  const root = createRoot(mount);
  try {
    await act(async () => root.render(
      <table><thead><tr><th><SkuWidthHandle /></th></tr></thead></table>,
    ));
    const table = mount.querySelector('table')!;
    const handle = mount.querySelector<HTMLElement>('[role="separator"]')!;
    const pointer = (type: string, clientX: number, pointerId = 1) =>
      act(() => { handle.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId, clientX, isPrimary: true })); });
    const key = (key: string) =>
      act(() => { handle.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key })); });
    handle.setPointerCapture = vi.fn();
    const initial = Number(handle.getAttribute('aria-valuenow'));

    await pointer('pointerdown', 100);
    expect(handle.setPointerCapture).toHaveBeenCalledWith(1);
    await pointer('pointermove', 180, 2);
    expect(handle.getAttribute('aria-valuenow')).toBe(String(initial));
    await pointer('pointermove', 180);
    expect(table.style.getPropertyValue('--sku-width')).toBe(`${initial + 80}px`);
    await pointer('pointermove', 5000);
    await pointer('lostpointercapture', 5000);
    await pointer('pointermove', 100);
    await key('ArrowRight');
    expect(handle.getAttribute('aria-valuenow')).toBe(handle.getAttribute('aria-valuemax'));
    await pointer('pointerdown', 5000);
    await pointer('pointermove', 0);
    await pointer('lostpointercapture', 0);
    await key('ArrowLeft');
    const min = Number(handle.getAttribute('aria-valuemin'));
    expect(table.style.getPropertyValue('--sku-width')).toBe(`${min}px`);
    await key('ArrowRight');
    expect(table.style.getPropertyValue('--sku-width')).toBe(`${min + 16}px`);
  } finally {
    await act(async () => root.unmount());
  }
});
