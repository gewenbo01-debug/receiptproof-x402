/**
 * Core configuration for ReceiptProof x402.
 */

export const SERVICE_ID = "receiptproof-x402";
export const SERVICE_NAME = "ReceiptProof x402";
export const SERVICE_VERSION = "1.1.0";
export const CANONICAL_URL = "https://receipt.psyverse.fun";
export const GITHUB_REPO_URL = "https://github.com/gewenbo01-debug/receiptproof-x402";
export const GLAMA_CONNECTOR_URL = "https://glama.ai/mcp/connectors/io.github.gewenbo01-debug/receiptproof-x402";
export const GLAMA_BADGE_URL = "https://glama.ai/mcp/connectors/io.github.gewenbo01-debug/receiptproof-x402/badges/score.svg";
export const HUB_URL = "https://sovereign-ai.psyverse.fun";

export const PAY_TO_ADDRESS = "0x240C74A953Fc04Fe8cD713c68b53e94d9b449F8C";
export const BASE_USDC_ADDRESS = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const FACILITATOR_URL = process.env.X402_FACILITATOR_URL || "https://facilitator.payai.network";
export const PAYMENT_PORTAL = "https://psyverse.fun/payment";
export const PAYPAL_URL = "https://paypal.me/gewenbo888/19";

export const LICENSE_SIGNING_SECRET =
  process.env.RECEIPTPROOF_LICENSE_SECRET || "receiptproof-x402-settlement-kit-secret-2026";

export const PRICING = {
  verifyAtomic: "3000", // $0.003 USDC on Base
  batchAtomic: "5000", // $0.005 USDC on Base
  finalityAtomic: "2000", // $0.002 USDC on Base
  importerSuiteAtomic: "5000", // $0.005 USDC on Base (vs $0.04 Six Places)
  duplicateCheckAtomic: "3000", // $0.003 USDC on Base (vs $0.01 Tracepair)
  kitUsd: 19,
  kitAtomic: 19_000_000,
};

export const EVM_PAYMENT_CHAINS = {
  base: {
    name: "Base Mainnet",
    chainId: 8453,
    finalizedConfirmations: 12,
    rpcUrl: "https://mainnet.base.org",
    rpcUrls: [
      "https://mainnet.base.org",
      "https://base-rpc.publicnode.com",
      "https://1rpc.io/base",
    ],
    tokens: {
      USDC: { address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", decimals: 6 },
    },
    explorer: "https://basescan.org/tx/",
  },
  arbitrum: {
    name: "Arbitrum One",
    chainId: 42161,
    finalizedConfirmations: 16,
    rpcUrl: "https://arb1.arbitrum.io/rpc",
    rpcUrls: [
      "https://arb1.arbitrum.io/rpc",
      "https://arbitrum-one-rpc.publicnode.com",
      "https://1rpc.io/arb",
    ],
    tokens: {
      USDC: { address: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", decimals: 6 },
      USDT: { address: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", decimals: 6 },
    },
    explorer: "https://arbiscan.io/tx/",
  },
  polygon: {
    name: "Polygon PoS",
    chainId: 137,
    finalizedConfirmations: 32,
    rpcUrl: "https://polygon-bor-rpc.publicnode.com",
    rpcUrls: [
      "https://polygon-bor-rpc.publicnode.com",
      "https://1rpc.io/matic",
      "https://polygon-rpc.com",
    ],
    tokens: {
      USDC: { address: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", decimals: 6 },
      USDT: { address: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F", decimals: 6 },
    },
    explorer: "https://polygonscan.com/tx/",
  },
  ethereum: {
    name: "Ethereum Mainnet",
    chainId: 1,
    finalizedConfirmations: 12,
    rpcUrl: "https://ethereum-rpc.publicnode.com",
    rpcUrls: [
      "https://ethereum-rpc.publicnode.com",
      "https://1rpc.io/eth",
      "https://cloudflare-eth.com",
    ],
    tokens: {
      USDC: { address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", decimals: 6 },
      USDT: { address: "0xdAC17F958D2ee523a2206206994597C13D831ec7", decimals: 6 },
    },
    explorer: "https://etherscan.io/tx/",
  },
  optimism: {
    name: "Optimism",
    chainId: 10,
    finalizedConfirmations: 12,
    rpcUrl: "https://mainnet.optimism.io",
    rpcUrls: [
      "https://mainnet.optimism.io",
      "https://optimism-rpc.publicnode.com",
      "https://1rpc.io/op",
    ],
    tokens: {
      USDC: { address: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85", decimals: 6 },
      USDT: { address: "0x94b008aA00579c1307B0EF2c499aD98a8ce58e58", decimals: 6 },
    },
    explorer: "https://optimistic.etherscan.io/tx/",
  },
};

export const RECEIPTPROOF_GUIDES = [
  {
    slug: "base-usdc-transfer-receipt-verifier-api",
    title: "Base & EVM USDC Transfer Receipt Verification API (No Explorer Keys)",
    description:
      "Cryptographically verify Base, Arbitrum, Polygon, Optimism, and Ethereum USDC/USDT transfer logs, recipient match, and SHA-256 evidence hashes via x402 or MCP.",
    keyword: "base usdc receipt verifier api",
    faqQ: "Why is checking txHash existence alone unsafe for USDC payment webhooks?",
    faqA: "A transaction hash can revert (status 0x0), transfer $0.01 instead of $19, send an unrelated spoofed ERC-20 token, or target a different recipient. ReceiptProof parses canonical USDC/USDT Transfer event logs and enforces exact recipient and minimum USD thresholds.",
    bodyParagraphs: [
      "Block explorer APIs enforce strict free-tier rate limits and charge $49-$199/month for multi-chain production throughput.",
      "ReceiptProof x402 runs deterministic multi-RPC failover across Base, Arbitrum, Polygon, Optimism, and Ethereum and emits an immutable SHA-256 evidenceHash per verified transfer.",
    ],
  },
  {
    slug: "anti-replay-idempotency-usdc-checkout",
    title: "Preventing Double-Spend & Replay Attacks in Crypto SaaS Checkouts",
    description:
      "Use composite chainId:txHash:logIndex idempotency keys and batch duplicate detection to stop replay unlocks across multi-chain USDC/USDT webhooks.",
    keyword: "usdc anti replay idempotency",
    faqQ: "How do I stop users from reusing one USDC txHash to unlock multiple orders?",
    faqA: "Key every settled fulfillment on the tuple (chainId, txHash, logIndex) in an atomic unique constraint or ledger, and use /api/receipt/batch to detect duplicate hashes in payout reconciliation.",
    bodyParagraphs: [
      "Even when a transaction receipt shows status 0x1 and valid USDC transfer logs, an attacker can resubmit the same txHash to claim extra digital downloads or API credits.",
      "Our $19 Verification Kit includes a production-ready anti-replay store and HMAC license signer so each txHash only unlocks once.",
    ],
  },
  {
    slug: "evm-l2-transaction-finality-confirmations",
    title: "Base, Arbitrum & Polygon Transaction Finality & Reorg Safety Thresholds",
    description:
      "Measure real-time block confirmations, block timestamps, and L1/L2 finality grades before releasing digital assets or agent escrow funds.",
    keyword: "base polygon confirmations finality api",
    faqQ: "How many confirmations should an AI agent wait for on Base vs Polygon vs Ethereum?",
    faqA: "Base and Optimism reach safe L2 sequencer confirmation quickly with 12+ blocks recommended for high-value unlocks, while Polygon PoS benefits from 32+ blocks against shallow reorgs. /api/receipt/finality returns exact confirmations and grade in 120ms.",
    bodyParagraphs: [
      "Releasing a digital product or escrow payout on 0 confirmations exposes merchants to uncle blocks and replaced transactions.",
      "ReceiptProof /api/receipt/finality ($0.002 Base USDC) calculates exact confirmations, effective gas price, and FINALIZED vs CONFIRMED status across 5 chains.",
    ],
  },
  {
    slug: "batch-stablecoin-payout-reconciliation",
    title: "Batch Stablecoin Payout & Escrow Reconciliation for AI Agent Marketplaces",
    description:
      "Verify up to 10 USDC/USDT transaction hashes across multiple chains in one deterministic API call with USD totals and replay detection.",
    keyword: "batch usdc receipt reconciliation api",
    faqQ: "Can AI agents reconcile multiple USDC payouts across chains in a single x402 call?",
    faqA: "Yes. POST or GET /api/receipt/batch ($0.005 Base USDC) verifies up to 10 transactions in parallel, flags duplicate hashes, and sums totalQualifiedUsd.",
    bodyParagraphs: [
      "Agent marketplaces and affiliate treasuries accumulate dozens of Base, Arbitrum, and Polygon micro-settlements every hour.",
      "ReceiptProof batches up to 10 receipt proofs into one deterministic reconciliation report with per-chain subtotals and SHA-256 batchEvidenceHash.",
    ],
  },
  {
    slug: "usdc-receipt-mcp-server-claude-cursor",
    title: "Adding Multi-Chain USDC Receipt Proof Tools to Claude, Cursor & LangGraph",
    description:
      "Connect 6 read-only annotated MCP tools for live Base/Arbitrum/Polygon/ETH USDC & USDT receipt verification via Streamable HTTP or local stdio.",
    keyword: "usdc receipt mcp server",
    faqQ: "Can I run ReceiptProof MCP locally with zero per-call x402 fees?",
    faqA: "Yes. Run npx -y github:gewenbo01-debug/receiptproof-x402 --stdio for zero-cost local stdio MCP tools, or connect directly to https://receipt.psyverse.fun/mcp.",
    bodyParagraphs: [
      "Payment agents, treasury scripts, and support bots can inspect real on-chain stablecoin receipts directly inside Claude Desktop or Cursor.",
      "All MCP tools enforce strict additionalProperties: false schemas and complete readOnlyHint annotations.",
    ],
  },
];
