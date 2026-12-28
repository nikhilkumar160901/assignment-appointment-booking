import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// jsdom doesn't implement layout APIs the UI calls for smooth scrolling.
Element.prototype.scrollIntoView = () => {};
window.requestAnimationFrame ??= (cb: FrameRequestCallback) => window.setTimeout(() => cb(0), 0);

afterEach(() => {
  cleanup();
  localStorage.clear();
});
