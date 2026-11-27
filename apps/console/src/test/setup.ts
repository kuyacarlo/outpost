import { beforeAll, afterEach, afterAll } from "vitest";
import { server, resetAll } from "./utils";

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  resetAll();
});
afterAll(() => server.close());
