import "@testing-library/jest-dom/vitest";

// jsdom's scrollTo exists but throws "not implemented"; TanStack Router calls it.
window.scrollTo = () => {};
if (typeof Element !== "undefined") {
  Element.prototype.scrollIntoView = () => {};
}
