import { Hono } from "hono";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { fetcher } from "itty-fetcher";
import { VeniceClient } from "venice-x402-client";
import { privateKeyToAccount } from "viem/accounts";
import { getStakedDiemBalance, getUsdcBalance } from "./rpc";
import type {
  ImgnX402BalanceResponse,
  VeniceAiRateLimitsResponse,
} from "./types";

const ACCOUNT_PAIRS = [
  { veniceKey: "VENICE_AI_1", walletKey: "WALLET_ADDRESS_1" },
  { veniceKey: "VENICE_AI_2", walletKey: "WALLET_ADDRESS_2" },
] as const;

const api = (apiKey: string) =>
  fetcher({
    base: "https://api.venice.ai/api",
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
  });

function fail(c: Context, err: unknown, step: string) {
  const e =
    err && typeof err === "object" ? (err as Record<string, unknown>) : null;
  const status: ContentfulStatusCode =
    e && typeof e.status === "number" && e.status >= 400
      ? (e.status as ContentfulStatusCode)
      : 500;
  return c.json({ error: errorMessage(err), step }, status);
}

const app = new Hono<{ Bindings: Env }>();

function errorMessage(err: unknown) {
  const e =
    err && typeof err === "object" ? (err as Record<string, unknown>) : null;
  return String(
    e?.error ??
      e?.shortMessage ??
      e?.message ??
      (err instanceof Error ? err.message : (err ?? "Request failed")),
  );
}

async function fetchVeniceAccount(
  env: Env,
  pair: (typeof ACCOUNT_PAIRS)[number],
) {
  const apiKey = env[pair.veniceKey];
  const wallet = env[pair.walletKey];
  const keyHint = (apiKey ?? "").slice(-4);
  const walletHint = wallet ? `${wallet.slice(0, 6)}…${wallet.slice(-4)}` : "";

  let res: VeniceAiRateLimitsResponse;
  try {
    res = await api(apiKey).get<VeniceAiRateLimitsResponse>(
      "/v1/api_keys/rate_limits",
    );
  } catch (err) {
    return {
      ok: false as const,
      keyHint,
      walletHint,
      error: errorMessage(err),
      step: "venice-ai-api",
    };
  }

  try {
    const stakedDiem = await getStakedDiemBalance(env, wallet);
    return {
      ok: true as const,
      keyHint,
      walletHint,
      diem: Number(res.data.balances.DIEM),
      stakedDiem,
      accessPermitted: res.data.accessPermitted,
      keyExpiration: res.data.keyExpiration,
      nextEpochBegins: res.data.nextEpochBegins,
    };
  } catch (err) {
    return {
      ok: false as const,
      keyHint,
      walletHint,
      error: errorMessage(err),
      step: "staked-diem-rpc",
    };
  }
}

app.get("/venice-ai", async (c) => {
  const accounts = await Promise.all(
    ACCOUNT_PAIRS.map((pair) => fetchVeniceAccount(c.env, pair)),
  );
  return c.json({ accounts });
});

app.get("/venice-x402", async (c) => {
  let step = "venice-x402-api";
  try {
    const client = new VeniceClient(c.env.VENICE_X402_PRIVATE_KEY ?? "", {
      timeoutMs: 10_000,
    });
    // Derived from the key so all three values describe the same wallet.
    const address = client.address;
    const { balanceUsd } = await client.getBalance();
    step = "usdc-rpc";
    const usdc = await getUsdcBalance(c.env, address);
    return c.json({
      balance: balanceUsd,
      usdc: Math.round(usdc * 1000) / 1000,
      address,
    });
  } catch (err) {
    return fail(c, err, step);
  }
});

// Same x402 wallet as /venice-x402: imgnAI keeps a second, off-chain balance
// for it that only its own API knows, behind a wallet proof instead of SIWE.
app.get("/imgn-x402", async (c) => {
  try {
    const wallet = privateKeyToAccount(
      c.env.VENICE_X402_PRIVATE_KEY as `0x${string}`,
    );
    const network = "eip155:8453";
    const issuedAt = Math.floor(Date.now() / 1000);
    const message = `imgnAI X-Sign-In-With-X\nWallet: ${wallet.address}\nNetwork: ${network}\nNonce: ${crypto.randomUUID()}\nIssued At: ${issuedAt}`;
    const res = await fetch(
      `https://kat.imgnai.com/v1/x402/balance/${wallet.address}`,
      {
        headers: {
          "X-Sign-In-With-X": btoa(
            JSON.stringify({
              network,
              address: wallet.address,
              message,
              signature: await wallet.signMessage({ message }),
              issued_at: issuedAt,
            }),
          ),
        },
        signal: AbortSignal.timeout(10_000),
      },
    );
    const data = (await res.json()) as ImgnX402BalanceResponse;
    if (!res.ok)
      throw Object.assign(new Error(data.detail ?? res.statusText), {
        status: res.status,
      });
    return c.json({
      balance: Number(data.balance_amount) / 10 ** data.decimals,
      address: wallet.address,
    });
  } catch (err) {
    return fail(c, err, "imgn-x402-api");
  }
});

app.get("/topup", async (c) => {
  try {
    const balance = await getUsdcBalance(c.env, c.env.TOPUP_ADDRESS);
    return c.json({
      balance: Math.round(balance * 1000) / 1000,
      topupAddress: c.env.TOPUP_ADDRESS,
    });
  } catch (err) {
    return fail(c, err, "usdc-rpc");
  }
});

export default app;
