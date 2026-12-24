"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};
const isApple = () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** "⌘K" on Apple devices, "Ctrl K" everywhere else. */
export function useShortcut(key: string) {
  const apple = useSyncExternalStore(noop, isApple, () => false);
  return apple ? "⌘" + key : "Ctrl " + key;
}
