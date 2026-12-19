export interface VeniceAiRateLimitsResponse {
  data: {
    accessPermitted: boolean;
    apiTier: { id: string; isCharged: boolean };
    balances: Record<string, number>;
    keyExpiration: string | null;
    nextEpochBegins: string;
    rateLimits: {
      apiModelId: string;
      rateLimits: { amount: number; type: string }[];
    }[];
  };
}

/** `detail` is what imgnAI's errors carry instead of `error`. */
export interface ImgnX402BalanceResponse {
  balance_amount: string;
  decimals: number;
  detail?: string;
}
