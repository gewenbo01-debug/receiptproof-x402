#!/usr/bin/env node
/**
 * ReceiptProof x402 CLI & local stdio MCP Server.
 * Usage:
 *   npx -y github:gewenbo01-debug/receiptproof-x402 --sample
 *   npx -y github:gewenbo01-debug/receiptproof-x402 --verify 0x... --chain base
 *   npx -y github:gewenbo01-debug/receiptproof-x402 --finality 0x... --chain polygon
 *   npx -y github:gewenbo01-debug/receiptproof-x402 --stdio
 */

import readline from "node:readline";
import { handleMcpRequest } from "../src/mcp.js";
import {
  checkDuplicateBaseUsdcPayment,
  checkTxFinality,
  generateImporterSuite,
  getSampleVerify,
  verifyStablecoinReceipt,
} from "../src/receiptEngine.js";

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--stdio") out.stdio = true;
    else if (a === "--sample") out.sample = true;
    else if (a === "--importer-suite") out.importerSuite = true;
    else if (a === "--count" && argv[i + 1]) out.count = Number(argv[++i]);
    else if (a === "--category" && argv[i + 1]) out.category = argv[++i];
    else if (a === "--duplicate") out.duplicate = true;
    else if (a === "--tx" && argv[i + 1]) out.txHash = argv[++i];
    else if (a === "--sender" && argv[i + 1]) out.sender = argv[++i];
    else if (a === "--amount-usd" && argv[i + 1]) out.amountUsd = Number(argv[++i]);
    else if (a === "--verify" && argv[i + 1]) out.verify = argv[++i];
    else if (a === "--finality" && argv[i + 1]) out.finality = argv[++i];
    else if (a === "--chain" && argv[i + 1]) out.chain = argv[++i];
    else if (a === "--recipient" && argv[i + 1]) out.recipient = argv[++i];
    else if (a === "--min-usd" && argv[i + 1]) out.minAmountUsd = Number(argv[++i]);
    else if (a === "--help" || a === "-h") out.help = true;
  }
  return out;
}

async function runStdio() {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of rl) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const req = JSON.parse(trimmed);
      const isNotification = req.id === undefined || req.id === null;
      const res = await handleMcpRequest({ body: req });
      if (!isNotification) {
        process.stdout.write(`${JSON.stringify(res.body)}\n`);
      }
    } catch (err) {
      process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: err.message } })}\n`);
    }
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.stdio) {
    await runStdio();
    return;
  }
  if (args.help) {
    console.log("ReceiptProof x402 CLI — --verify <txHash> --chain <base|arbitrum|polygon|ethereum|optimism>, --finality <txHash>, --importer-suite [--count 24], --duplicate [--tx 0x... | --sender 0x... --recipient 0x...], --sample, --stdio");
    return;
  }
  if (args.importerSuite) {
    const res = generateImporterSuite({ count: args.count || 24, category: args.category || "all" });
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  if (args.duplicate) {
    const res = await checkDuplicateBaseUsdcPayment({
      txHash: args.txHash || "",
      sender: args.sender || "",
      recipient: args.recipient || "",
      amountUsd: args.amountUsd ?? null,
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  if (args.finality) {
    const res = await checkTxFinality({ chain: args.chain || "base", txHash: args.finality });
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  if (args.verify) {
    const res = await verifyStablecoinReceipt({
      chain: args.chain || "base",
      txHash: args.verify,
      recipient: args.recipient || "",
      minAmountUsd: args.minAmountUsd || 0,
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  console.log(JSON.stringify(getSampleVerify(), null, 2));
}

main().catch((err) => {
  console.error(JSON.stringify({ error: err.message }));
  process.exit(1);
});
