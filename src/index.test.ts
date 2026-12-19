import { expect, test } from "bun:test";
import { generatePrivateKey, privateKeyToAddress } from "viem/accounts";
import app from "./index";

// Deliberately malformed so both x402 routes fail before any network call.
const badKey = { VENICE_X402_PRIVATE_KEY: "0xleak-me-if-you-dare" } as Env;

test("GET /imgn-x402 reports a bad key without leaking it", async () => {
  const res = await app.request("/imgn-x402", undefined, badKey);
  expect(res.status).toBe(500);
  expect(await res.json()).toEqual({
    error: "invalid private key, expected hex or 32 bytes, got string",
    step: "imgn-x402-api",
  });
});

test("GET /venice-x402 reports a bad key without leaking it", async () => {
  const res = await app.request("/venice-x402", undefined, badKey);
  expect(res.status).toBe(500);
  expect(await res.json()).toEqual({
    error: "Invalid private key format",
    step: "venice-x402-api",
  });
});

// Live, like rpc.test.ts: hits the real Venice API and Base RPC with a random,
// never-funded key. Pins the names the page reads and that the address is
// derived from the key.
test(
  "GET /venice-x402 returns balance, usdc and the address derived from the key",
  async () => {
    const key = generatePrivateKey();
    const res = await app.request("/venice-x402", undefined, {
      VENICE_X402_PRIVATE_KEY: key,
      RPC_URL: "https://evm.stupidtech.net",
    } as Env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["address", "balance", "usdc"]);
    expect(body.address).toBe(privateKeyToAddress(key));
    expect(typeof body.balance).toBe("number");
    expect(typeof body.usdc).toBe("number");
  },
  20_000, // the route itself gives up on Venice after 10 s
);

// Live, like the Venice one: hits the real imgnAI API with a random,
// never-funded key.
test(
  "GET /imgn-x402 returns balance and the address derived from the key",
  async () => {
    const key = generatePrivateKey();
    const res = await app.request("/imgn-x402", undefined, {
      VENICE_X402_PRIVATE_KEY: key,
    } as Env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["address", "balance"]);
    expect(body.address).toBe(privateKeyToAddress(key));
    expect(body.balance).toBe(0);
  },
  20_000,
);
