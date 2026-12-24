import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Unmount after every test, then let work React has already queued finish while jsdom still exists.
// Otherwise a late step can read `window` after the environment is gone and fail the whole run.
const nextTurn = setImmediate; // kept here so a test's fake timers cannot replace it
afterEach(async () => {
  cleanup();
  await new Promise((resolve) => nextTurn(resolve));
});

// jsdom does not implement modal dialogs. The app opens and closes them through these two methods.
if (typeof HTMLDialogElement !== "undefined") {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
}
