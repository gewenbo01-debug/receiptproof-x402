/**
 * Streamable HTTP & stdio MCP Server for ReceiptProof x402.
 */

import { PRICING, SERVICE_ID, SERVICE_NAME, SERVICE_VERSION } from "./config.js";
import {
  batchVerifyReceipts,
  checkDuplicateBaseUsdcPayment,
  checkTxFinality,
  generateImporterSuite,
  validateBatchParams,
  validateDuplicateCheckParams,
  validateImporterSuiteParams,
  validateVerifyParams,
  verifyStablecoinReceipt,
} from "./receiptEngine.js";
import { buildPaymentRequiredBody, extractPaymentHeader, verifyAndSettleX402 } from "./x402.js";

const TOOL_LIST = [
  {
    name: "verify_usdc_receipt",
    description:
      "Cryptographically verify a USDC/USDT transfer receipt across Base, Arbitrum, Polygon, Ethereum, or Optimism with recipient/amount checks, confirmations, and SHA-256 evidenceHash.",
    annotations: {
      title: "5-Chain USDC/USDT Receipt Verifier",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["txHash"],
      properties: {
        chain: { type: "string", enum: ["base", "arbitrum", "polygon", "ethereum", "optimism"], description: "EVM chain key (default base)" },
        txHash: { type: "string", minLength: 66, maxLength: 66, description: "0x-prefixed 64-hex transaction hash" },
        recipient: { type: "string", minLength: 42, maxLength: 42, description: "Optional expected recipient 0x address" },
        sender: { type: "string", minLength: 42, maxLength: 42, description: "Optional expected sender 0x address" },
        token: { type: "string", enum: ["USDC", "USDT"], description: "Optional stablecoin symbol filter" },
        minAmountUsd: { type: "number", minimum: 0, description: "Optional minimum USD amount threshold" },
        minConfirmations: { type: "integer", minimum: 0, maximum: 500, description: "Minimum block confirmations (default 1)" },
      },
    },
  },
  {
    name: "batch_verify_receipts",
    description:
      "Batch verify up to 10 USDC/USDT receipts across Base, Arbitrum, Polygon, Ethereum, and Optimism with duplicate/replay detection and totalQualifiedUsd calculation.",
    annotations: {
      title: "Batch Stablecoin Receipt Reconciliation",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["items"],
      properties: {
        items: {
          type: "array",
          minItems: 1,
          maxItems: 10,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["txHash"],
            properties: {
              chain: { type: "string", enum: ["base", "arbitrum", "polygon", "ethereum", "optimism"] },
              txHash: { type: "string", minLength: 66, maxLength: 66 },
            },
          },
          description: "1 to 10 transactions to verify and reconcile",
        },
        defaultChain: { type: "string", enum: ["base", "arbitrum", "polygon", "ethereum", "optimism"] },
        recipient: { type: "string", minLength: 42, maxLength: 42 },
        minAmountUsd: { type: "number", minimum: 0 },
      },
    },
  },
  {
    name: "check_tx_finality",
    description:
      "Inspect real-time block confirmations, block timestamp, gas used, and L1/L2 finality grade (FINALIZED vs CONFIRMED vs REVERTED) for any EVM transaction.",
    annotations: {
      title: "EVM Transaction Finality & Gas Oracle",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["txHash"],
      properties: {
        chain: { type: "string", enum: ["base", "arbitrum", "polygon", "ethereum", "optimism"] },
        txHash: { type: "string", minLength: 66, maxLength: 66 },
      },
    },
  },
  {
    name: "verify_usdc_receipt_paid",
    description:
      "Paid x402 endpoint ($0.003 Base USDC): 5-chain USDC/USDT receipt proof with ERC-20 log decode, anti-replay idempotency keys & SHA-256 evidenceHash.",
    annotations: {
      title: "Paid 5-Chain USDC Receipt Proof (x402)",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["txHash"],
      properties: {
        chain: { type: "string", enum: ["base", "arbitrum", "polygon", "ethereum", "optimism"] },
        txHash: { type: "string", minLength: 66, maxLength: 66 },
        recipient: { type: "string", minLength: 42, maxLength: 42 },
        minAmountUsd: { type: "number", minimum: 0 },
      },
    },
  },
  {
    name: "batch_verify_receipts_paid",
    description:
      "Paid x402 endpoint ($0.005 Base USDC): verify up to 10 USDC/USDT receipts across 5 chains with duplicate detection.",
    annotations: {
      title: "Paid Batch Receipt Reconciliation (x402)",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["items"],
      properties: {
        items: {
          type: "array",
          minItems: 1,
          maxItems: 10,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["txHash"],
            properties: {
              chain: { type: "string", enum: ["base", "arbitrum", "polygon", "ethereum", "optimism"] },
              txHash: { type: "string", minLength: 66, maxLength: 66 },
            },
          },
        },
        defaultChain: { type: "string", enum: ["base", "arbitrum", "polygon", "ethereum", "optimism"] },
        recipient: { type: "string", minLength: 42, maxLength: 42 },
        minAmountUsd: { type: "number", minimum: 0 },
      },
    },
  },
  {
    name: "check_tx_finality_paid",
    description:
      "Paid x402 endpoint ($0.002 Base USDC): real-time block confirmations, timestamp, gas & finality grade.",
    annotations: {
      title: "Paid EVM Tx Finality Check (x402)",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["txHash"],
      properties: {
        chain: { type: "string", enum: ["base", "arbitrum", "polygon", "ethereum", "optimism"] },
        txHash: { type: "string", minLength: 66, maxLength: 66 },
      },
    },
  },
  {
    name: "generate_receipt_importer_suite",
    description:
      "Generate up to 240 synthetic Base USDC receipt reconciliation tests across 8 failure modes (duplicates, pending, wrong network, spoofed ERC-20, precision drift) and optionally grade importer submissions.",
    annotations: {
      title: "Base USDC Importer Test Suite Generator",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        count: { type: "integer", minimum: 1, maximum: 240, description: "Number of synthetic cases (1-240, default 24)" },
        category: { type: "string", enum: ["all", "valid_finalized", "duplicate_log_index", "pending_unfinalized", "wrong_network_chain", "wrong_token_contract", "precision_decimal_drift", "zero_value_or_reverted", "multi_transfer_split_tx"] },
        seed: { type: "string", maxLength: 64 },
      },
    },
  },
  {
    name: "check_duplicate_base_usdc_payment",
    description:
      "Detect whether a Base Mainnet USDC payment settled twice by scanning eth_getLogs using txHash or sender/recipient/amountUsd.",
    annotations: {
      title: "Base USDC Duplicate Settlement Detector",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        txHash: { type: "string", minLength: 66, maxLength: 66 },
        sender: { type: "string", minLength: 42, maxLength: 42 },
        recipient: { type: "string", minLength: 42, maxLength: 42 },
        amountUsd: { type: "number", minimum: 0 },
        lookbackBlocks: { type: "integer", minimum: 1, maximum: 10000 },
      },
    },
  },
  {
    name: "generate_receipt_importer_suite_paid",
    description:
      "Paid x402 endpoint ($0.005 Base USDC): generate up to 240 synthetic Base USDC receipt importer tests with expected atomic totals.",
    annotations: {
      title: "Paid Base USDC Importer Suite (x402)",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        count: { type: "integer", minimum: 1, maximum: 240 },
        category: { type: "string", enum: ["all", "valid_finalized", "duplicate_log_index", "pending_unfinalized", "wrong_network_chain", "wrong_token_contract", "precision_decimal_drift", "zero_value_or_reverted", "multi_transfer_split_tx"] },
        seed: { type: "string", maxLength: 64 },
      },
    },
  },
  {
    name: "check_duplicate_base_usdc_payment_paid",
    description:
      "Paid x402 endpoint ($0.003 Base USDC): detect duplicate Base USDC settlements via eth_getLogs.",
    annotations: {
      title: "Paid Base USDC Duplicate Detector (x402)",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        txHash: { type: "string", minLength: 66, maxLength: 66 },
        sender: { type: "string", minLength: 42, maxLength: 42 },
        recipient: { type: "string", minLength: 42, maxLength: 42 },
        amountUsd: { type: "number", minimum: 0 },
        lookbackBlocks: { type: "integer", minimum: 1, maximum: 10000 },
      },
    },
  },
];

export const MCP_TOOLS = TOOL_LIST;

function jsonRpcOk(id, result) {
  return { status: 200, body: { jsonrpc: "2.0", id: id ?? null, result } };
}

function jsonRpcErr(id, code, message, data = undefined) {
  return { status: 200, body: { jsonrpc: "2.0", id: id ?? null, error: { code, message, data } } };
}

function toolTextResult(data, isError = false) {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
    structuredContent: data,
    isError,
  };
}

async function handlePaidMcpCall({ id, args, headers, meta, resourceUrl, amountAtomic, description, validator, runner }) {
  const errMsg = validator ? validator(args) : null;
  if (errMsg) return jsonRpcOk(id, toolTextResult({ error: errMsg }, true));

  const paymentPayload = extractPaymentHeader(headers || {}, meta);
  if (!paymentPayload) {
    const reqBody = buildPaymentRequiredBody({ amountAtomic, resourceUrl, description });
    return jsonRpcErr(id, 402, "Payment Required (Base USDC via x402)", reqBody);
  }

  const settled = await verifyAndSettleX402({
    paymentPayload,
    amountAtomic,
    resourceUrl,
    description,
  });
  if (!settled.ok) {
    const reqBody = {
      ...buildPaymentRequiredBody({ amountAtomic, resourceUrl, description }),
      verificationFailedReason: settled.reason,
    };
    return jsonRpcErr(id, 402, settled.reason, reqBody);
  }

  const result = await runner();
  return jsonRpcOk(id, toolTextResult({ ...result, x402_settlement: settled.settlement }));
}

export async function handleMcpRequest({ body, headers = {}, baseUrl = "https://receipt.psyverse.fun" }) {
  if (!body || typeof body !== "object") {
    return jsonRpcErr(null, -32600, "Invalid JSON-RPC request body");
  }

  const { id, method, params } = body;

  if (method === "initialize") {
    return jsonRpcOk(id, {
      protocolVersion: "2024-11-05",
      capabilities: { tools: { listChanged: false } },
      serverInfo: {
        name: SERVICE_ID,
        title: SERVICE_NAME,
        version: SERVICE_VERSION,
      },
    });
  }

  if (method === "notifications/initialized" || method === "ping") {
    return jsonRpcOk(id, {});
  }

  if (method === "tools/list") {
    return jsonRpcOk(id, { tools: TOOL_LIST });
  }

  if (method === "tools/call") {
    const toolName = params?.name;
    const args = params?.arguments || {};
    const meta = params?._meta || null;

    if (toolName === "verify_usdc_receipt") {
      const errMsg = validateVerifyParams(args);
      if (errMsg) return jsonRpcOk(id, toolTextResult({ error: errMsg }, true));
      const data = await verifyStablecoinReceipt(args);
      return jsonRpcOk(id, toolTextResult(data));
    }

    if (toolName === "batch_verify_receipts") {
      const errMsg = validateBatchParams(args);
      if (errMsg) return jsonRpcOk(id, toolTextResult({ error: errMsg }, true));
      const data = await batchVerifyReceipts(args);
      return jsonRpcOk(id, toolTextResult(data));
    }

    if (toolName === "check_tx_finality") {
      const errMsg = validateVerifyParams(args);
      if (errMsg) return jsonRpcOk(id, toolTextResult({ error: errMsg }, true));
      const data = await checkTxFinality(args);
      return jsonRpcOk(id, toolTextResult(data));
    }

    if (toolName === "generate_receipt_importer_suite") {
      const errMsg = validateImporterSuiteParams(args);
      if (errMsg) return jsonRpcOk(id, toolTextResult({ error: errMsg }, true));
      const data = generateImporterSuite(args);
      return jsonRpcOk(id, toolTextResult(data));
    }

    if (toolName === "check_duplicate_base_usdc_payment") {
      const errMsg = validateDuplicateCheckParams(args);
      if (errMsg) return jsonRpcOk(id, toolTextResult({ error: errMsg }, true));
      const data = await checkDuplicateBaseUsdcPayment(args);
      return jsonRpcOk(id, toolTextResult(data));
    }

    if (toolName === "verify_usdc_receipt_paid") {
      return handlePaidMcpCall({
        id,
        args,
        headers,
        meta,
        resourceUrl: `${baseUrl}/api/receipt/verify`,
        amountAtomic: PRICING.verifyAtomic,
        description: "5-chain USDC/USDT transfer receipt evidence & anti-replay key ($0.003 Base USDC)",
        validator: validateVerifyParams,
        runner: () => verifyStablecoinReceipt(args),
      });
    }

    if (toolName === "batch_verify_receipts_paid") {
      return handlePaidMcpCall({
        id,
        args,
        headers,
        meta,
        resourceUrl: `${baseUrl}/api/receipt/batch`,
        amountAtomic: PRICING.batchAtomic,
        description: "Batch verify up to 10 USDC/USDT receipts with replay detection ($0.005 Base USDC)",
        validator: validateBatchParams,
        runner: () => batchVerifyReceipts(args),
      });
    }

    if (toolName === "check_tx_finality_paid") {
      return handlePaidMcpCall({
        id,
        args,
        headers,
        meta,
        resourceUrl: `${baseUrl}/api/receipt/finality`,
        amountAtomic: PRICING.finalityAtomic,
        description: "EVM tx finality grade, confirmations & block timestamp oracle ($0.002 Base USDC)",
        validator: validateVerifyParams,
        runner: () => checkTxFinality(args),
      });
    }

    if (toolName === "generate_receipt_importer_suite_paid") {
      return handlePaidMcpCall({
        id,
        args,
        headers,
        meta,
        resourceUrl: `${baseUrl}/api/receipt/importer-suite`,
        amountAtomic: PRICING.importerSuiteAtomic,
        description: "Base USDC receipt importer synthetic test suite & accuracy grader ($0.005 Base USDC)",
        validator: validateImporterSuiteParams,
        runner: () => generateImporterSuite(args),
      });
    }

    if (toolName === "check_duplicate_base_usdc_payment_paid") {
      return handlePaidMcpCall({
        id,
        args,
        headers,
        meta,
        resourceUrl: `${baseUrl}/api/receipt/duplicate-check`,
        amountAtomic: PRICING.duplicateCheckAtomic,
        description: "Base Mainnet duplicate USDC payment detector via eth_getLogs ($0.003 Base USDC)",
        validator: validateDuplicateCheckParams,
        runner: () => checkDuplicateBaseUsdcPayment(args),
      });
    }

    return jsonRpcErr(id, -32601, `Unknown tool: ${toolName}`);
  }

  return jsonRpcErr(id, -32601, `Method not found: ${method}`);
}
