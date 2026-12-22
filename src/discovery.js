/**
 * Discovery descriptors for ReceiptProof x402: /.well-known/x402.json, /openapi.json, /llms.txt
 */

import {
  BASE_USDC_ADDRESS,
  CANONICAL_URL,
  GITHUB_REPO_URL,
  HUB_URL,
  PAYMENT_PORTAL,
  PAY_TO_ADDRESS,
  PRICING,
  SERVICE_NAME,
  SERVICE_VERSION,
} from "./config.js";
import {
  getSampleBatch,
  getSampleDuplicateCheck,
  getSampleFinality,
  getSampleImporterSuite,
  getSampleVerify,
} from "./receiptEngine.js";

function buildAccept(amountAtomic, description, resourceUrl) {
  return [
    {
      scheme: "exact",
      network: "eip155:8453",
      amount: String(amountAtomic),
      asset: BASE_USDC_ADDRESS,
      payTo: PAY_TO_ADDRESS,
      maxTimeoutSeconds: 120,
      extra: {
        name: "USD Coin",
        version: "2",
        resource: resourceUrl,
        description,
      },
    },
  ];
}

export function buildX402Catalog(baseUrl = CANONICAL_URL) {
  return {
    version: "x402/2",
    x402Version: 2,
    service: `${SERVICE_NAME} — 5-Chain USDC/USDT Transfer Receipt Evidence & Finality Oracle`,
    provider: {
      name: SERVICE_NAME,
      description:
        "Zero-API-key Base, Arbitrum, Polygon, Optimism, and Ethereum USDC/USDT transfer receipt verifier, batch payout reconciliation, anti-replay idempotency keys, and finality oracle via Base USDC (x402) or MCP.",
      ens: "gewenbo.eth",
      wallet: PAY_TO_ADDRESS,
      url: baseUrl,
      github: GITHUB_REPO_URL,
      paymentPortal: PAYMENT_PORTAL,
      bundleHub: HUB_URL,
    },
    mcp: {
      transport: "streamable-http",
      url: `${baseUrl}/mcp`,
      tools: [
        "verify_usdc_receipt",
        "batch_verify_receipts",
        "check_tx_finality",
        "generate_receipt_importer_suite",
        "check_duplicate_base_usdc_payment",
        "verify_usdc_receipt_paid",
        "batch_verify_receipts_paid",
        "check_tx_finality_paid",
        "generate_receipt_importer_suite_paid",
        "check_duplicate_base_usdc_payment_paid",
      ],
    },
    resources: [
      {
        method: "GET",
        url: `${baseUrl}/api/sample/verify`,
        pricing: "FREE",
        description: "Deterministic 5-chain USDC/USDT receipt proof sample output",
      },
      {
        method: "GET",
        url: `${baseUrl}/api/sample/batch`,
        pricing: "FREE",
        description: "Deterministic batch payout reconciliation & anti-replay sample",
      },
      {
        method: "GET",
        url: `${baseUrl}/api/sample/finality`,
        pricing: "FREE",
        description: "Deterministic tx finality & block confirmation sample",
      },
      {
        method: "GET",
        url: `${baseUrl}/api/sample/importer-suite`,
        pricing: "FREE",
        description: "Free 8-case Base USDC receipt importer test fixture sample",
      },
      {
        method: "GET",
        url: `${baseUrl}/api/sample/duplicate-check`,
        pricing: "FREE",
        description: "Free Base USDC duplicate settlement check sample",
      },
      {
        method: "GET",
        url: `${baseUrl}/api/receipt/verify`,
        pricing: "$0.003 USDC (Base)",
        description: "Cryptographic 5-chain USDC/USDT transfer receipt verification, ERC-20 log decode & SHA-256 evidenceHash",
        accepts: buildAccept(
          PRICING.verifyAtomic,
          "5-chain USDC/USDT transfer receipt evidence & anti-replay key ($0.003 Base USDC)",
          `${baseUrl}/api/receipt/verify`
        ),
      },
      {
        method: "POST",
        url: `${baseUrl}/api/receipt/batch`,
        pricing: "$0.005 USDC (Base)",
        description: "Batch verify up to 10 USDC/USDT receipts across Base/Arbitrum/Polygon/ETH/OP with replay detection",
        accepts: buildAccept(
          PRICING.batchAtomic,
          "Batch verify up to 10 USDC/USDT txHashes with duplicate detection ($0.005 Base USDC)",
          `${baseUrl}/api/receipt/batch`
        ),
      },
      {
        method: "GET",
        url: `${baseUrl}/api/receipt/finality`,
        pricing: "$0.002 USDC (Base)",
        description: "Real-time EVM L1/L2 transaction finality grade, confirmations & gas oracle",
        accepts: buildAccept(
          PRICING.finalityAtomic,
          "EVM tx finality grade, confirmations & block timestamp oracle ($0.002 Base USDC)",
          `${baseUrl}/api/receipt/finality`
        ),
      },
      {
        method: "GET",
        url: `${baseUrl}/api/receipt/importer-suite`,
        pricing: "$0.005 USDC (Base)",
        description: "Up to 240 synthetic Base USDC receipt reconciliation tests (duplicates, pending, wrong network, spoofed ERC-20, precision drift) with optional grading ($0.005 Base USDC)",
        accepts: buildAccept(
          PRICING.importerSuiteAtomic,
          "Base USDC receipt importer synthetic test suite & accuracy grader ($0.005 Base USDC)",
          `${baseUrl}/api/receipt/importer-suite`
        ),
      },
      {
        method: "GET",
        url: `${baseUrl}/api/receipt/duplicate-check`,
        pricing: "$0.003 USDC (Base)",
        description: "Check whether a Base USDC payment settled twice via txHash or sender/recipient/amount eth_getLogs scan ($0.003 Base USDC)",
        accepts: buildAccept(
          PRICING.duplicateCheckAtomic,
          "Base Mainnet duplicate USDC payment detector via eth_getLogs ($0.003 Base USDC)",
          `${baseUrl}/api/receipt/duplicate-check`
        ),
      },
    ],
  };
}

export function buildOpenApiSpec(baseUrl = CANONICAL_URL) {
  return {
    openapi: "3.1.0",
    info: {
      title: `${SERVICE_NAME} API`,
      version: SERVICE_VERSION,
      description:
        "Zero-API-key 5-chain USDC/USDT transfer receipt proof, batch payout reconciliation, and tx finality oracle with x402 Base USDC micropayments.",
      "x-guidance":
        "Use FREE /api/sample/verify, /api/sample/batch, /api/sample/finality, /api/sample/importer-suite, /api/sample/duplicate-check for schema previews. Use PAID /api/receipt/verify ($0.003), /api/receipt/batch ($0.005), /api/receipt/finality ($0.002), /api/receipt/importer-suite ($0.005), or /api/receipt/duplicate-check ($0.003) via Base USDC x402.",
      contact: { name: "Gewenbo", url: PAYMENT_PORTAL },
    },
    servers: [{ url: baseUrl }],
    paths: {
      "/api/health": {
        get: {
          operationId: "healthCheck",
          summary: "Service health & payment configuration",
          security: [],
          responses: { "200": { description: "Healthy service status" } },
        },
      },
      "/api/sample/verify": {
        get: {
          operationId: "sampleReceiptVerify",
          summary: "Free deterministic USDC receipt verification sample",
          security: [],
          responses: { "200": { description: "Sample receipt verification JSON" } },
        },
      },
      "/api/sample/batch": {
        get: {
          operationId: "sampleBatchVerify",
          summary: "Free deterministic batch payout reconciliation sample",
          security: [],
          responses: { "200": { description: "Sample batch verification JSON" } },
        },
      },
      "/api/sample/finality": {
        get: {
          operationId: "sampleTxFinality",
          summary: "Free deterministic tx finality sample",
          security: [],
          responses: { "200": { description: "Sample tx finality JSON" } },
        },
      },
      "/api/sample/importer-suite": {
        get: {
          operationId: "sampleImporterSuite",
          summary: "Free 8-case Base USDC receipt importer test suite sample",
          security: [],
          responses: { "200": { description: "Sample Base USDC importer suite JSON" } },
        },
      },
      "/api/sample/duplicate-check": {
        get: {
          operationId: "sampleDuplicateCheck",
          summary: "Free Base USDC duplicate payment detection sample",
          security: [],
          responses: { "200": { description: "Sample duplicate payment check JSON" } },
        },
      },
      "/api/receipt/verify": {
        get: {
          operationId: "verifyUsdcReceiptX402",
          summary: "Verify USDC/USDT Transfer logs, recipient, amount & SHA-256 evidenceHash across 5 EVM chains ($0.003 Base USDC)",
          "x-payment-info": {
            protocols: [{ x402: { network: "eip155:8453", asset: "USDC" } }],
            price: { mode: "fixed", amount: "0.003", currency: "USD" },
          },
          parameters: [
            { name: "chain", in: "query", schema: { type: "string", default: "base", enum: ["base", "arbitrum", "polygon", "ethereum", "optimism"] } },
            { name: "txHash", in: "query", required: true, schema: { type: "string" } },
            { name: "recipient", in: "query", schema: { type: "string" } },
            { name: "sender", in: "query", schema: { type: "string" } },
            { name: "token", in: "query", schema: { type: "string", enum: ["USDC", "USDT"] } },
            { name: "minAmountUsd", in: "query", schema: { type: "number" } },
            { name: "minConfirmations", in: "query", schema: { type: "integer", default: 1 } },
          ],
          responses: {
            "200": { description: "Verified USDC/USDT receipt evidence JSON", content: { "application/json": { example: getSampleVerify() } } },
            "402": { description: "x402 Payment Required ($0.003 Base USDC)" },
          },
        },
      },
      "/api/receipt/batch": {
        get: {
          operationId: "batchVerifyReceiptsX402",
          summary: "Batch verify up to 10 txHashes across Base/Arbitrum/Polygon/ETH/OP with replay detection ($0.005 Base USDC)",
          "x-payment-info": {
            protocols: [{ x402: { network: "eip155:8453", asset: "USDC" } }],
            price: { mode: "fixed", amount: "0.005", currency: "USD" },
          },
          parameters: [
            { name: "txHashes", in: "query", schema: { type: "string", description: "Comma-separated 0x txHashes (up to 10)" } },
            { name: "chain", in: "query", schema: { type: "string", default: "base" } },
            { name: "recipient", in: "query", schema: { type: "string" } },
            { name: "minAmountUsd", in: "query", schema: { type: "number" } },
          ],
          responses: {
            "200": { description: "Batch payout reconciliation JSON", content: { "application/json": { example: getSampleBatch() } } },
            "402": { description: "x402 Payment Required ($0.005 Base USDC)" },
          },
        },
      },
      "/api/receipt/finality": {
        get: {
          operationId: "checkTxFinalityX402",
          summary: "Check EVM L1/L2 block confirmations, timestamp, gas & finality grade ($0.002 Base USDC)",
          "x-payment-info": {
            protocols: [{ x402: { network: "eip155:8453", asset: "USDC" } }],
            price: { mode: "fixed", amount: "0.002", currency: "USD" },
          },
          parameters: [
            { name: "chain", in: "query", schema: { type: "string", default: "base" } },
            { name: "txHash", in: "query", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": { description: "Tx finality report JSON", content: { "application/json": { example: getSampleFinality() } } },
            "402": { description: "x402 Payment Required ($0.002 Base USDC)" },
          },
        },
      },
      "/api/receipt/importer-suite": {
        get: {
          operationId: "generateImporterSuiteX402Get",
          summary: "Generate up to 240 synthetic Base USDC receipt importer test cases across 8 failure modes ($0.005 Base USDC)",
          "x-payment-info": {
            protocols: [{ x402: { network: "eip155:8453", asset: "USDC" } }],
            price: { mode: "fixed", amount: "0.005", currency: "USD" },
          },
          parameters: [
            { name: "count", in: "query", schema: { type: "integer", default: 24, minimum: 1, maximum: 240 } },
            { name: "category", in: "query", schema: { type: "string", default: "all" } },
            { name: "seed", in: "query", schema: { type: "string", default: "base-usdc-v1" } },
          ],
          responses: {
            "200": { description: "Synthetic Base USDC importer test suite JSON", content: { "application/json": { example: getSampleImporterSuite() } } },
            "402": { description: "x402 Payment Required ($0.005 Base USDC)" },
          },
        },
        post: {
          operationId: "generateImporterSuiteX402Post",
          summary: "Generate and optionally grade up to 240 synthetic Base USDC receipt importer tests ($0.005 Base USDC)",
          "x-payment-info": {
            protocols: [{ x402: { network: "eip155:8453", asset: "USDC" } }],
            price: { mode: "fixed", amount: "0.005", currency: "USD" },
          },
          requestBody: {
            required: false,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    count: { type: "integer", default: 24 },
                    category: { type: "string", default: "all" },
                    seed: { type: "string", default: "base-usdc-v1" },
                    submissions: { type: "array", items: { type: "object" } },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "Synthetic Base USDC importer test suite + grading JSON" },
            "402": { description: "x402 Payment Required ($0.005 Base USDC)" },
          },
        },
      },
      "/api/receipt/duplicate-check": {
        get: {
          operationId: "checkDuplicateBaseUsdcGet",
          summary: "Detect duplicate Base USDC settlements by txHash or sender/recipient/amount via eth_getLogs ($0.003 Base USDC)",
          "x-payment-info": {
            protocols: [{ x402: { network: "eip155:8453", asset: "USDC" } }],
            price: { mode: "fixed", amount: "0.003", currency: "USD" },
          },
          parameters: [
            { name: "txHash", in: "query", schema: { type: "string" } },
            { name: "sender", in: "query", schema: { type: "string" } },
            { name: "recipient", in: "query", schema: { type: "string" } },
            { name: "amountUsd", in: "query", schema: { type: "number" } },
            { name: "lookbackBlocks", in: "query", schema: { type: "integer", default: 1500 } },
          ],
          responses: {
            "200": { description: "Duplicate Base USDC check report JSON", content: { "application/json": { example: getSampleDuplicateCheck() } } },
            "402": { description: "x402 Payment Required ($0.003 Base USDC)" },
          },
        },
        post: {
          operationId: "checkDuplicateBaseUsdcPost",
          summary: "Detect duplicate Base USDC settlements via POST ($0.003 Base USDC)",
          "x-payment-info": {
            protocols: [{ x402: { network: "eip155:8453", asset: "USDC" } }],
            price: { mode: "fixed", amount: "0.003", currency: "USD" },
          },
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    txHash: { type: "string" },
                    sender: { type: "string" },
                    recipient: { type: "string" },
                    amountUsd: { type: "number" },
                    lookbackBlocks: { type: "integer", default: 1500 },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "Duplicate Base USDC check report JSON" },
            "402": { description: "x402 Payment Required ($0.003 Base USDC)" },
          },
        },
      },
    },
  };
}

export function buildLlmsTxt(baseUrl = CANONICAL_URL) {
  return `# ${SERVICE_NAME}
> Zero-API-key 5-chain USDC/USDT transfer receipt evidence, batch reconciliation & finality oracle for AI agents and crypto SaaS checkouts.

## Endpoints
- Health: ${baseUrl}/api/health
- Free Samples: ${baseUrl}/api/sample/verify | ${baseUrl}/api/sample/batch | ${baseUrl}/api/sample/finality | ${baseUrl}/api/sample/importer-suite | ${baseUrl}/api/sample/duplicate-check
- Paid x402 Receipt Verify ($0.003 Base USDC): ${baseUrl}/api/receipt/verify?chain=base&txHash=0x...
- Paid x402 Batch Reconcile ($0.005 Base USDC): ${baseUrl}/api/receipt/batch
- Paid x402 Tx Finality ($0.002 Base USDC): ${baseUrl}/api/receipt/finality?chain=base&txHash=0x...
- Paid x402 Importer Test Suite ($0.005 Base USDC): ${baseUrl}/api/receipt/importer-suite?count=240
- Paid x402 Duplicate Base USDC Check ($0.003 Base USDC): ${baseUrl}/api/receipt/duplicate-check?txHash=0x...
- Remote MCP (Streamable HTTP): ${baseUrl}/mcp
- Local stdio CLI: npx -y github:gewenbo01-debug/receiptproof-x402 --stdio
- $19 Multi-Chain Verifier Kit ZIP (5 chains + PayPal): ${baseUrl}/#checkout
- All-Kit Sovereign AI Bundle ($59): ${HUB_URL}
`;
}
