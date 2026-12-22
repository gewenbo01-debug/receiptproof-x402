import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import http from "node:http";
import { EVM_PAYMENT_CHAINS, PAY_TO_ADDRESS } from "../src/config.js";
import {
  batchVerifyReceipts,
  checkDuplicateBaseUsdcPayment,
  checkTxFinality,
  decodeReceiptTransfers,
  generateImporterSuite,
  verifyStablecoinReceipt,
} from "../src/receiptEngine.js";
import { routeRequest } from "../src/router.js";
import { buildSampleZipBuffer, buildZipBuffer, issueKitToken, matchStablecoinTransferFromReceipt, verifyKitToken } from "../src/txVerifier.js";

const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const SAMPLE_TX = "0x4e7c9b7f98d8b2e3a1f05f29c7b6a12d5e7f890123456789abcdef0123456789";
const SAMPLE_TX_2 = "0x99999b7f98d8b2e3a1f05f29c7b6a12d5e7f890123456789abcdef0123456789";
const PAD = (addr) => `0x000000000000000000000000${addr.slice(2).toLowerCase()}`;

function makeMockFetcher({ status = "0x1", amountAtomic = 19_000_000n, tokenAddr = EVM_PAYMENT_CHAINS.base.tokens.USDC.address } = {}) {
  return async (_url, opts) => {
    const body = JSON.parse(opts.body);
    if (body.method === "eth_blockNumber") {
      return { ok: true, json: async () => ({ jsonrpc: "2.0", id: 1, result: "0x2760020" }) };
    }
    if (body.method === "eth_getBlockByNumber") {
      return { ok: true, json: async () => ({ jsonrpc: "2.0", id: 1, result: { timestamp: "0x67598000" } }) };
    }
    if (body.method === "eth_getTransactionReceipt") {
      return {
        ok: true,
        json: async () => ({
          jsonrpc: "2.0",
          id: 1,
          result: {
            status,
            blockNumber: "0x2760000",
            from: "0x1111111111111111111111111111111111111111",
            to: tokenAddr,
            gasUsed: "0xd368",
            effectiveGasPrice: "0x3b9aca00",
            logs: [
              {
                address: tokenAddr,
                logIndex: "0x2",
                topics: [TRANSFER_TOPIC, PAD("0x1111111111111111111111111111111111111111"), PAD(PAY_TO_ADDRESS)],
                data: `0x${amountAtomic.toString(16)}`,
              },
            ],
          },
        }),
      };
    }
    if (body.method === "eth_getLogs") {
      return {
        ok: true,
        json: async () => ({
          jsonrpc: "2.0",
          id: 1,
          result: [
            {
              transactionHash: SAMPLE_TX,
              blockNumber: "0x2760000",
              logIndex: "0x2",
              topics: [TRANSFER_TOPIC, PAD("0x1111111111111111111111111111111111111111"), PAD(PAY_TO_ADDRESS)],
              data: `0x${amountAtomic.toString(16)}`,
            },
            {
              transactionHash: SAMPLE_TX_2,
              blockNumber: "0x276000a",
              logIndex: "0x1",
              topics: [TRANSFER_TOPIC, PAD("0x1111111111111111111111111111111111111111"), PAD(PAY_TO_ADDRESS)],
              data: `0x${amountAtomic.toString(16)}`,
            },
          ],
        }),
      };
    }
    throw new Error(`Unexpected RPC method ${body.method}`);
  };
}

async function runTests() {
  // 1. Receipt verification & evidenceHash
  const res = await verifyStablecoinReceipt(
    { chain: "base", txHash: SAMPLE_TX, recipient: PAY_TO_ADDRESS, minAmountUsd: 19 },
    makeMockFetcher()
  );
  assert.equal(res.verified, true);
  assert.equal(res.finalityGrade, "FINALIZED");
  assert.equal(res.confirmations, 33);
  assert.equal(res.totalQualifiedUsd, 19);
  assert.equal(res.evidenceHash.length, 64);
  assert.equal(res.idempotencyKeys[0], `8453:${SAMPLE_TX}:2`);

  // 2. Reverted tx rejection
  const reverted = await verifyStablecoinReceipt(
    { chain: "base", txHash: SAMPLE_TX_2 },
    makeMockFetcher({ status: "0x0" })
  );
  assert.equal(reverted.verified, false);
  assert.equal(reverted.finalityGrade, "REVERTED");

  // 3. Batch anti-replay duplicate detection
  const batch = await batchVerifyReceipts(
    { items: [SAMPLE_TX, SAMPLE_TX], defaultChain: "base", recipient: PAY_TO_ADDRESS, minAmountUsd: 1 },
    makeMockFetcher()
  );
  assert.equal(batch.verifiedCount, 1);
  assert.equal(batch.replayDetectedCount, 1);
  assert.equal(batch.totalQualifiedUsd, 19);

  // 4. Tx finality & Arbitrum USDT decode
  const finality = await checkTxFinality({ chain: "arbitrum", txHash: SAMPLE_TX }, makeMockFetcher({ tokenAddr: EVM_PAYMENT_CHAINS.arbitrum.tokens.USDT.address }));
  assert.equal(finality.chainId, 42161);
  assert.equal(finality.totalStablecoinUsd, 19);

  // 5. Token & ZIP builder
  const token = issueKitToken({ payer: "0x1111111111111111111111111111111111111111", chain: "base", txHash: SAMPLE_TX, amountUsd: 19 });
  assert.equal(verifyKitToken(token).valid, true);
  const proZip = buildZipBuffer();
  const sampleZip = buildSampleZipBuffer();
  assert.equal(proZip.slice(0, 2).toString(), "PK");
  assert.equal(sampleZip.slice(0, 2).toString(), "PK");

  // 6. Match stablecoin transfer helper
  const decoded = decodeReceiptTransfers(
    {
      logs: [{ address: EVM_PAYMENT_CHAINS.polygon.tokens.USDC.address, topics: [TRANSFER_TOPIC, PAD("0x1111111111111111111111111111111111111111"), PAD(PAY_TO_ADDRESS)], data: "0x121eac0" }],
    },
    EVM_PAYMENT_CHAINS.polygon
  );
  assert.equal(decoded.stablecoinTransfers[0].symbol, "USDC");
  assert.equal(
    matchStablecoinTransferFromReceipt(
      { status: "0x1", logs: [{ address: EVM_PAYMENT_CHAINS.polygon.tokens.USDC.address, topics: [TRANSFER_TOPIC, PAD("0x1111111111111111111111111111111111111111"), PAD(PAY_TO_ADDRESS)], data: "0x121eac0" }] },
      EVM_PAYMENT_CHAINS.polygon,
      19
    ).amountUsd,
    19
  );

  // 7. HTTP server & MCP integration tests
  const server = http.createServer((req, res) => routeRequest(req, res));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    for (const p of ["/", "/api/health", "/api/sample/verify", "/api/sample/batch", "/api/sample/finality", "/api/sample/importer-suite", "/api/sample/duplicate-check", "/api/preview", "/api/kit-manifest", "/api/sample-kit", "/proof", "/badge.svg", "/openapi.json", "/.well-known/x402.json", "/.well-known/mcp.json", "/llms.txt", "/sitemap.xml", "/robots.txt", "/icon.svg"]) {
      const r = await fetch(`${baseUrl}${p}`);
      assert.equal(r.status, 200, `GET ${p} failed with ${r.status}`);
      const h = await fetch(`${baseUrl}${p}`, { method: "HEAD" });
      assert.equal(h.status, 200, `HEAD ${p} failed with ${h.status}`);
    }

    for (const paid of ["/api/receipt/verify", "/api/receipt/batch", "/api/receipt/finality", "/api/receipt/importer-suite", "/api/receipt/duplicate-check"]) {
      const r = await fetch(`${baseUrl}${paid}`);
      assert.equal(r.status, 402, `Expected 402 on GET ${paid}`);
      assert.ok(r.headers.get("payment-required"), `Missing PAYMENT-REQUIRED header on GET ${paid}`);
      const rPost = await fetch(`${baseUrl}${paid}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      assert.equal(rPost.status, 402, `Expected 402 on POST ${paid}`);
    }

    const mcpInit = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
    });
    assert.equal(mcpInit.status, 200);
    const mcpList = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
    });
    const listJson = await mcpList.json();
    assert.equal(listJson.result.tools.length, 10);
    for (const tool of listJson.result.tools) {
      assert.equal(tool.annotations.readOnlyHint, true);
      assert.equal(tool.inputSchema.additionalProperties, false);
    }

    const mcpSuite = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "generate_receipt_importer_suite", arguments: { count: 16 } } }),
    });
    const suiteJson = await mcpSuite.json();
    assert.equal(suiteJson.result.structuredContent.caseCount, 16);
  } finally {
    server.close();
  }

  // 7b. Importer suite 240 cases + grading + duplicate Base USDC check
  const suite240 = generateImporterSuite({ count: 240, seed: "ci-check" });
  assert.equal(suite240.caseCount, 240);
  assert.equal(suite240.totalEventRows, 330);
  const graded = generateImporterSuite({
    count: 8,
    seed: "ci-grade",
    submissions: suite240.cases.slice(0, 8).map((c, idx) => ({
      caseId: `case-${String(idx + 1).padStart(3, "0")}`,
      accepted: c.expectedAccepted,
      atomicAmount: c.expectedAtomicAmount,
    })),
  });
  assert.equal(graded.grading.gradedCount, 8);

  const dupRes = await checkDuplicateBaseUsdcPayment(
    { txHash: SAMPLE_TX, lookbackBlocks: 1000 },
    makeMockFetcher()
  );
  assert.equal(dupRes.isDuplicate, true);
  assert.equal(dupRes.duplicateRisk, "DUPLICATE_DETECTED");
  assert.equal(dupRes.uniqueTxCount, 2);
  assert.equal(dupRes.totalSettledUsd, 38);

  // 8. CLI --sample, --importer-suite, and --stdio roundtrip
  const cliSample = spawnSync("node", ["bin/cli.mjs", "--sample"], { encoding: "utf8" });
  assert.equal(cliSample.status, 0);
  assert.equal(JSON.parse(cliSample.stdout).verified, true);

  const cliSuite = spawnSync("node", ["bin/cli.mjs", "--importer-suite", "--count", "16"], { encoding: "utf8" });
  assert.equal(cliSuite.status, 0);
  assert.equal(JSON.parse(cliSuite.stdout).caseCount, 16);

  const stdioRes = spawnSync("node", ["bin/cli.mjs", "--stdio"], {
    input: `${JSON.stringify({ jsonrpc: "2.0", id: 9, method: "tools/list", params: {} })}\n`,
    encoding: "utf8",
  });
  assert.equal(stdioRes.status, 0);
  assert.equal(JSON.parse(stdioRes.stdout.trim()).result.tools.length, 10);

  console.log("PASS: All ReceiptProof x402 unit, anti-replay, ZIP, HTTP, 402, and stdio MCP checks passed.");
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
