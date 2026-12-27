# ReceiptProof x402

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-gewenbo01-debug-receiptproof-x402-793c0d24/badge.svg)](https://www.tensorblock.co/mcp/servers/github-gewenbo01-debug-receiptproof-x402-793c0d24)

Zero-API-key 5-chain USDC/USDT Transfer Receipt Evidence, Batch Payout Reconciliation & EVM Finality Oracle (Base, Arbitrum, Polygon, Ethereum, Optimism) for AI agents and crypto SaaS checkouts.

## Links

- **Live:** [receipt.psyverse.fun](https://receipt.psyverse.fun)
- **GitHub:** [github.com/gewenbo01-debug/receiptproof-x402](https://github.com/gewenbo01-debug/receiptproof-x402)
- **Glama MCP Connector:** [glama.ai/mcp/connectors/io.github.gewenbo01-debug/receiptproof-x402](https://glama.ai/mcp/connectors/io.github.gewenbo01-debug/receiptproof-x402)
- **Sovereign AI Bundle ($59):** [sovereign-ai.psyverse.fun](https://sovereign-ai.psyverse.fun)
- **Payment Portal:** [psyverse.fun/payment](https://psyverse.fun/payment)

## Quick Start (Zero-Cost Local MCP / CLI)

```bash
npx -y github:gewenbo01-debug/receiptproof-x402 --sample
npx -y github:gewenbo01-debug/receiptproof-x402 --verify 0x... --chain base
npx -y github:gewenbo01-debug/receiptproof-x402 --finality 0x... --chain polygon
npx -y github:gewenbo01-debug/receiptproof-x402 --stdio
```

## Paid x402 Base USDC Endpoints

- `GET/POST /api/receipt/verify` — `$0.003` Base USDC (5-chain USDC/USDT Transfer log decode, recipient/minUSD verification & SHA-256 `evidenceHash`)
- `GET/POST /api/receipt/batch` — `$0.005` Base USDC (Batch verify up to 10 txHashes with duplicate/replay detection)
- `GET/POST /api/receipt/finality` — `$0.002` Base USDC (Block confirmations, timestamp, gas & `FINALIZED` grade)
- `POST /mcp` — Streamable HTTP MCP server (`6` read-only annotated tools)

## Anti-Replay Verifier Kit ($19)

Unlock the 8-file production ZIP via 5-chain USDC/USDT (`/api/verify-tx`) or PayPal: [receipt.psyverse.fun/#checkout](https://receipt.psyverse.fun/#checkout).

## About

Part of the [Psyverse](https://psyverse.fun) portfolio by [Gewenbo](https://psyverse.fun) (`gewenbo.eth`).
