import { createContext, useContext, useLayoutEffect } from 'react';

/** What the page on screen has drawn so far: its headers, and how many frames are still loading. */
const headers = new Set<HTMLElement>();
const listeners = new Set<() => void>();
let loadingFrames = 0;

const notify = () => listeners.forEach((listener) => listener());

export function addHeader(el: HTMLElement): () => void {
  headers.add(el);
  notify();
  return () => {
    headers.delete(el);
    notify();
  };
}

export function isEdgeHeader(el: HTMLElement, edge: 'first' | 'last'): boolean {
  const beyond = edge === 'first' ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
  return [...headers].every((other) => other === el || !(el.compareDocumentPosition(other) & beyond));
}

/** Runs `listener` now and after every change. Called from layout effects, so the screen is right before it is painted. */
export function watchPageFrame(listener: () => void): () => void {
  listeners.add(listener);
  listener();
  return () => {
    listeners.delete(listener);
  };
}

export const waitsForHeader = () => headers.size === 0 && loadingFrames > 0;

/** True inside a card, dialog or drawer: a placeholder there needs no frame of its own. */
export const InsideFrameContext = createContext(false);

/** For a placeholder that stands in for a part of the page. Returns whether something around it already draws the frame. */
export function useLoadingFrame(): boolean {
  const framed = useContext(InsideFrameContext);
  useLayoutEffect(() => {
    if (framed) return undefined;
    loadingFrames += 1;
    notify();
    return () => {
      loadingFrames -= 1;
      notify();
    };
  }, [framed]);
  return framed;
}
