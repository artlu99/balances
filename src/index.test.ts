import { expect, test } from "bun:test";
import app from "./index";

// Deliberately malformed so the route fails before any network call.
const env = {
  VENICE_X402_ADDRESS: "0x8C846CfD03bD524e28E695d8aFe23eFE5F98446B",
  VENICE_X402_PRIVATE_KEY: "0xleak-me-if-you-dare",
} as Env;

test("GET /venice-x402 reports a bad key without leaking it", async () => {
  const res = await app.request("/venice-x402", undefined, env);
  expect(res.status).toBe(500);
  expect(await res.json()).toEqual({
    error: "Invalid private key format",
    step: "venice-x402-api",
  });
});
