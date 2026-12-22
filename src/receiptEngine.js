/**
 * Zero-API-key 5-chain EVM USDC/USDT Transfer Receipt Evidence, Batch Reconciliation & Finality Engine.
 */

import crypto from "node:crypto";
import { EVM_PAYMENT_CHAINS } from "./config.js";

const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const RPC_CACHE = new Map();

function getCached(key) {
  const entry = RPC_CACHE.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    RPC_CACHE.delete(key);
    return null;
  }
  return entry.value;
}

function setCached(key, value, ttlMs = 30_000) {
  if (RPC_CACHE.size > 400) {
    const firstKey = RPC_CACHE.keys().next().value;
    if (firstKey) RPC_CACHE.delete(firstKey);
  }
  RPC_CACHE.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export function isValidTxHash(hash) {
  return typeof hash === "string" && /^0x[0-9a-fA-F]{64}$/.test(hash.trim());
}

export function isValidAddress(addr) {
  return typeof addr === "string" && /^0x[0-9a-fA-F]{40}$/.test(addr.trim());
}

function topicToAddress(topic) {
  if (!topic || typeof topic !== "string" || topic.length < 42) return "";
  return `0x${topic.slice(-40).toLowerCase()}`;
}

function sha256(obj) {
  return crypto.createHash("sha256").update(JSON.stringify(obj)).digest("hex");
}

function parseHexInt(hex) {
  if (!hex || typeof hex !== "string") return 0;
  const n = Number.parseInt(hex, 16);
  return Number.isFinite(n) ? n : 0;
}

function parseHexBigInt(hex) {
  if (!hex || typeof hex !== "string") return 0n;
  try {
    return BigInt(hex);
  } catch {
    return 0n;
  }
}

export function normalizeChainKey(chain) {
  const raw = String(chain || "base").trim().toLowerCase();
  const aliases = {
    "8453": "base",
    "eip155:8453": "base",
    "base-mainnet": "base",
    "42161": "arbitrum",
    "eip155:42161": "arbitrum",
    arb: "arbitrum",
    "arbitrum-one": "arbitrum",
    "137": "polygon",
    "eip155:137": "polygon",
    matic: "polygon",
    "1": "ethereum",
    "eip155:1": "ethereum",
    eth: "ethereum",
    mainnet: "ethereum",
    "10": "optimism",
    "eip155:10": "optimism",
    op: "optimism",
  };
  return aliases[raw] || raw;
}

export async function rpcCallWithFailover(chainConfig, method, params, fetcher = fetch, timeoutMs = 4500) {
  const urls = Array.isArray(chainConfig.rpcUrls) && chainConfig.rpcUrls.length
    ? chainConfig.rpcUrls
    : [chainConfig.rpcUrl];

  let lastError = null;
  for (const url of urls) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetcher(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "ReceiptProof-x402/1.0",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: controller.signal,
      });
      if (!res.ok) {
        lastError = new Error(`RPC HTTP ${res.status} from ${url}`);
        continue;
      }
      const data = await res.json();
      if (data?.error) {
        lastError = new Error(data.error.message || `RPC error from ${url}`);
        continue;
      }
      return { result: data?.result ?? null, rpcUsed: url };
    } catch (err) {
      lastError = err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError || new Error(`All RPC endpoints failed for ${chainConfig.name}`);
}

export function decodeReceiptTransfers(receipt, chainConfig, customTokenAddress = "") {
  const tokenMap = {};
  for (const [symbol, meta] of Object.entries(chainConfig.tokens || {})) {
    tokenMap[meta.address.toLowerCase()] = { symbol, decimals: meta.decimals, knownStablecoin: true };
  }
  if (isValidAddress(customTokenAddress)) {
    const lc = customTokenAddress.trim().toLowerCase();
    if (!tokenMap[lc]) {
      tokenMap[lc] = { symbol: "CUSTOM_ERC20", decimals: 6, knownStablecoin: false };
    }
  }

  const allTransfers = [];
  const stablecoinTransfers = [];

  for (const log of receipt?.logs || []) {
    const topics = log.topics || [];
    if (topics.length < 3 || String(topics[0]).toLowerCase() !== TRANSFER_TOPIC) continue;
    const contract = String(log.address || "").toLowerCase();
    const from = topicToAddress(topics[1]);
    const to = topicToAddress(topics[2]);
    const rawAmount = parseHexBigInt(log.data || "0x0");
    const logIndex = parseHexInt(log.logIndex || "0x0");
    const meta = tokenMap[contract];

    const entry = {
      logIndex,
      contract,
      from,
      to,
      rawAmount: rawAmount.toString(),
      symbol: meta ? meta.symbol : "ERC20",
      decimals: meta ? meta.decimals : null,
      knownStablecoin: Boolean(meta?.knownStablecoin),
      amountFormatted: meta ? Number(rawAmount) / 10 ** meta.decimals : null,
    };
    allTransfers.push(entry);
    if (meta) {
      stablecoinTransfers.push(entry);
    }
  }

  return { allTransfers, stablecoinTransfers };
}

export function validateVerifyParams({ chain, txHash, recipient, sender, minAmountUsd, tokenAddress }) {
  const chainKey = normalizeChainKey(chain || "base");
  if (!EVM_PAYMENT_CHAINS[chainKey]) {
    return `Unsupported chain '${chain}'. Supported: ${Object.keys(EVM_PAYMENT_CHAINS).join(", ")}`;
  }
  if (!isValidTxHash(txHash)) {
    return "Invalid txHash: expected 0x followed by 64 hex characters.";
  }
  if (recipient && !isValidAddress(recipient)) {
    return "Invalid recipient address: expected 0x followed by 40 hex characters.";
  }
  if (sender && !isValidAddress(sender)) {
    return "Invalid sender address: expected 0x followed by 40 hex characters.";
  }
  if (tokenAddress && !isValidAddress(tokenAddress)) {
    return "Invalid tokenAddress: expected 0x followed by 40 hex characters.";
  }
  if (minAmountUsd !== undefined && minAmountUsd !== null && minAmountUsd !== "") {
    const n = Number(minAmountUsd);
    if (!Number.isFinite(n) || n < 0 || n > 1_000_000_000) {
      return "Invalid minAmountUsd: must be a non-negative number.";
    }
  }
  return null;
}

export function validateBatchParams({ items, defaultChain = "base", minAmountUsd }) {
  if (!Array.isArray(items) || items.length === 0) {
    return "Provide items array (1 to 10 transactions) or comma-separated txHashes.";
  }
  if (items.length > 10) {
    return "Maximum 10 transactions allowed per batch verification call.";
  }
  const baseErr = validateVerifyParams({
    chain: defaultChain,
    txHash: "0x" + "0".repeat(64),
    minAmountUsd,
  });
  if (baseErr) return baseErr;

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const txHash = typeof it === "string" ? it : it?.txHash;
    const ch = typeof it === "string" ? defaultChain : it?.chain || defaultChain;
    const err = validateVerifyParams({ chain: ch, txHash });
    if (err) return `items[${i}]: ${err}`;
  }
  return null;
}

export async function verifyStablecoinReceipt(
  {
    chain = "base",
    txHash,
    recipient = "",
    sender = "",
    token = "",
    tokenAddress = "",
    minAmountUsd = 0,
    minConfirmations = 1,
  },
  fetcher = fetch
) {
  const err = validateVerifyParams({ chain, txHash, recipient, sender, minAmountUsd, tokenAddress });
  if (err) throw new Error(err);

  const chainKey = normalizeChainKey(chain);
  const chainConfig = EVM_PAYMENT_CHAINS[chainKey];
  const cleanHash = txHash.trim().toLowerCase();
  const minUsd = Number(minAmountUsd || 0);
  const minConf = Math.max(0, Number(minConfirmations || 1));
  const wantRecipient = recipient ? recipient.trim().toLowerCase() : "";
  const wantSender = sender ? sender.trim().toLowerCase() : "";
  const wantToken = token ? token.trim().toUpperCase() : "";

  const cacheKey = `receipt:${chainKey}:${cleanHash}:${wantRecipient}:${wantSender}:${wantToken}:${minUsd}:${minConf}:${tokenAddress.toLowerCase()}`;
  const cached = getCached(cacheKey);
  if (cached) return { ...cached, cached: true };

  const [receiptCall, blockCall] = await Promise.all([
    rpcCallWithFailover(chainConfig, "eth_getTransactionReceipt", [cleanHash], fetcher),
    rpcCallWithFailover(chainConfig, "eth_blockNumber", [], fetcher),
  ]);

  const receipt = receiptCall.result;
  const latestBlock = parseHexInt(blockCall.result);

  if (!receipt) {
    return {
      service: "receiptproof-x402",
      found: false,
      verified: false,
      chain: chainKey,
      chainName: chainConfig.name,
      chainId: chainConfig.chainId,
      txHash: cleanHash,
      explorerUrl: `${chainConfig.explorer}${cleanHash}`,
      reason: `Transaction receipt not found or still pending on ${chainConfig.name}.`,
      latestBlock,
      checkedAt: new Date().toISOString(),
    };
  }

  const blockNumber = parseHexInt(receipt.blockNumber);
  const confirmations = latestBlock >= blockNumber && blockNumber > 0 ? latestBlock - blockNumber + 1 : 0;
  const txSucceeded = receipt.status === "0x1";

  let blockTimestamp = null;
  if (receipt.blockNumber) {
    try {
      const blk = await rpcCallWithFailover(
        chainConfig,
        "eth_getBlockByNumber",
        [receipt.blockNumber, false],
        fetcher,
        2500
      );
      if (blk?.result?.timestamp) {
        blockTimestamp = new Date(parseHexInt(blk.result.timestamp) * 1000).toISOString();
      }
    } catch {
      blockTimestamp = null;
    }
  }

  const { allTransfers, stablecoinTransfers } = decodeReceiptTransfers(receipt, chainConfig, tokenAddress);
  const qualifiedTransfers = stablecoinTransfers.filter((t) => {
    if (wantRecipient && t.to !== wantRecipient) return false;
    if (wantSender && t.from !== wantSender) return false;
    if (wantToken && t.symbol !== wantToken) return false;
    if (minUsd > 0 && (t.amountFormatted === null || t.amountFormatted < minUsd)) return false;
    return true;
  });

  const totalQualifiedUsd = Number(
    qualifiedTransfers.reduce((acc, t) => acc + (t.amountFormatted || 0), 0).toFixed(6)
  );
  const totalStablecoinUsd = Number(
    stablecoinTransfers.reduce((acc, t) => acc + (t.amountFormatted || 0), 0).toFixed(6)
  );

  let finalityGrade = "REVERTED";
  if (txSucceeded) {
    if (confirmations >= chainConfig.finalizedConfirmations) finalityGrade = "FINALIZED";
    else if (confirmations >= 1) finalityGrade = "CONFIRMED";
    else finalityGrade = "PENDING";
  }

  const verified = Boolean(
    txSucceeded &&
    confirmations >= minConf &&
    qualifiedTransfers.length > 0
  );

  const primaryTransfer = qualifiedTransfers[0] || stablecoinTransfers[0] || null;
  const idempotencyKeys = qualifiedTransfers.map((t) => `${chainConfig.chainId}:${cleanHash}:${t.logIndex}`);

  const evidencePayload = {
    chainId: chainConfig.chainId,
    txHash: cleanHash,
    blockNumber,
    status: receipt.status,
    qualifiedTransfers: qualifiedTransfers.map((t) => ({
      logIndex: t.logIndex,
      symbol: t.symbol,
      from: t.from,
      to: t.to,
      rawAmount: t.rawAmount,
    })),
  };

  const result = {
    service: "receiptproof-x402",
    found: true,
    verified,
    txSucceeded,
    finalityGrade,
    chain: chainKey,
    chainName: chainConfig.name,
    chainId: chainConfig.chainId,
    txHash: cleanHash,
    explorerUrl: `${chainConfig.explorer}${cleanHash}`,
    blockNumber,
    latestBlock,
    confirmations,
    recommendedFinalityBlocks: chainConfig.finalizedConfirmations,
    blockTimestamp,
    txFrom: receipt.from ? String(receipt.from).toLowerCase() : null,
    txTo: receipt.to ? String(receipt.to).toLowerCase() : null,
    gasUsed: parseHexInt(receipt.gasUsed),
    effectiveGasPriceWei: parseHexBigInt(receipt.effectiveGasPrice).toString(),
    filtersApplied: {
      recipient: wantRecipient || null,
      sender: wantSender || null,
      token: wantToken || null,
      minAmountUsd: minUsd,
      minConfirmations: minConf,
    },
    primaryTransfer,
    totalQualifiedUsd,
    totalStablecoinUsd,
    qualifiedTransferCount: qualifiedTransfers.length,
    stablecoinTransferCount: stablecoinTransfers.length,
    totalErc20TransferCount: allTransfers.length,
    qualifiedTransfers,
    idempotencyKeys,
    evidenceHash: sha256(evidencePayload),
    rpcUsed: receiptCall.rpcUsed,
    checkedAt: new Date().toISOString(),
  };

  setCached(cacheKey, result, finalityGrade === "FINALIZED" ? 60_000 : 8_000);
  return result;
}

export async function checkTxFinality({ chain = "base", txHash }, fetcher = fetch) {
  const err = validateVerifyParams({ chain, txHash });
  if (err) throw new Error(err);
  const res = await verifyStablecoinReceipt({ chain, txHash, minConfirmations: 0 }, fetcher);
  return {
    service: "receiptproof-x402",
    found: res.found,
    chain: res.chain,
    chainName: res.chainName,
    chainId: res.chainId,
    txHash: res.txHash,
    txSucceeded: res.txSucceeded ?? false,
    finalityGrade: res.finalityGrade ?? "NOT_FOUND",
    blockNumber: res.blockNumber ?? null,
    latestBlock: res.latestBlock ?? null,
    confirmations: res.confirmations ?? 0,
    recommendedFinalityBlocks: res.recommendedFinalityBlocks ?? null,
    blockTimestamp: res.blockTimestamp ?? null,
    gasUsed: res.gasUsed ?? null,
    effectiveGasPriceWei: res.effectiveGasPriceWei ?? null,
    stablecoinTransferCount: res.stablecoinTransferCount ?? 0,
    totalStablecoinUsd: res.totalStablecoinUsd ?? 0,
    evidenceHash: res.evidenceHash ?? null,
    explorerUrl: res.explorerUrl,
    checkedAt: res.checkedAt,
  };
}

export async function batchVerifyReceipts(
  { items, defaultChain = "base", recipient = "", minAmountUsd = 0, minConfirmations = 1 },
  fetcher = fetch
) {
  const err = validateBatchParams({ items, defaultChain, minAmountUsd });
  if (err) throw new Error(err);

  const seen = new Set();
  const normalized = items.map((it) => {
    const txHash = (typeof it === "string" ? it : it.txHash).trim().toLowerCase();
    const chain = normalizeChainKey(typeof it === "string" ? defaultChain : it.chain || defaultChain);
    const dedupKey = `${chain}:${txHash}`;
    const isDuplicateInBatch = seen.has(dedupKey);
    seen.add(dedupKey);
    return { chain, txHash, isDuplicateInBatch };
  });

  const settled = await Promise.all(
    normalized.map(async (entry) => {
      if (entry.isDuplicateInBatch) {
        return {
          chain: entry.chain,
          txHash: entry.txHash,
          verified: false,
          replayDetected: true,
          reason: "Duplicate txHash on same chain detected in batch (anti-replay blocked).",
          totalQualifiedUsd: 0,
        };
      }
      const res = await verifyStablecoinReceipt(
        {
          chain: entry.chain,
          txHash: entry.txHash,
          recipient,
          minAmountUsd,
          minConfirmations,
        },
        fetcher
      );
      return {
        chain: res.chain,
        chainName: res.chainName,
        txHash: res.txHash,
        verified: res.verified,
        replayDetected: false,
        finalityGrade: res.finalityGrade || "NOT_FOUND",
        confirmations: res.confirmations || 0,
        totalQualifiedUsd: res.totalQualifiedUsd || 0,
        primaryToken: res.primaryTransfer?.symbol || null,
        idempotencyKeys: res.idempotencyKeys || [],
        evidenceHash: res.evidenceHash || null,
      };
    })
  );

  const verifiedCount = settled.filter((x) => x.verified).length;
  const replayCount = settled.filter((x) => x.replayDetected).length;
  const totalQualifiedUsd = Number(
    settled.reduce((acc, x) => acc + (x.verified ? x.totalQualifiedUsd : 0), 0).toFixed(6)
  );

  return {
    service: "receiptproof-x402",
    totalSubmitted: settled.length,
    verifiedCount,
    failedCount: settled.length - verifiedCount,
    replayDetectedCount: replayCount,
    totalQualifiedUsd,
    batchEvidenceHash: sha256(settled.map((s) => ({ c: s.chain, h: s.txHash, v: s.verified, e: s.evidenceHash }))),
    results: settled,
    checkedAt: new Date().toISOString(),
  };
}

export function getSampleVerify() {
  const sampleTx = "0x4e7c9b7f98d8b2e3a1f05f29c7b6a12d5e7f890123456789abcdef0123456789";
  const sampleRecipient = "0x240c74a953fc04fe8cd713c68b53e94d9b449f8c";
  return {
    service: "receiptproof-x402",
    sample: true,
    found: true,
    verified: true,
    txSucceeded: true,
    finalityGrade: "FINALIZED",
    chain: "base",
    chainName: "Base Mainnet",
    chainId: 8453,
    txHash: sampleTx,
    explorerUrl: `https://basescan.org/tx/${sampleTx}`,
    blockNumber: 41289450,
    latestBlock: 41289594,
    confirmations: 145,
    recommendedFinalityBlocks: 12,
    blockTimestamp: "2026-12-11T12:15:00.000Z",
    primaryTransfer: {
      logIndex: 3,
      contract: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
      from: "0x171d8021b98c53dcbb3c9c30cbbbeb1b01850fca",
      to: sampleRecipient,
      rawAmount: "19000000",
      symbol: "USDC",
      decimals: 6,
      knownStablecoin: true,
      amountFormatted: 19,
    },
    totalQualifiedUsd: 19,
    qualifiedTransferCount: 1,
    idempotencyKeys: [`8453:${sampleTx}:3`],
    evidenceHash: "d91c82b0c659f5c6c4a8d96e2f2e0f6f41a2b3c4d5e6f708192a3b4c5d6e7f80",
  };
}

export function getSampleBatch() {
  return {
    service: "receiptproof-x402",
    sample: true,
    totalSubmitted: 2,
    verifiedCount: 1,
    failedCount: 1,
    replayDetectedCount: 1,
    totalQualifiedUsd: 19,
    batchEvidenceHash: "8c3f9a21b40e71c89d5a3b0e9123456789abcdef0123456789abcdef01234567",
    results: [
      {
        chain: "base",
        chainName: "Base Mainnet",
        txHash: "0x4e7c9b7f98d8b2e3a1f05f29c7b6a12d5e7f890123456789abcdef0123456789",
        verified: true,
        replayDetected: false,
        finalityGrade: "FINALIZED",
        confirmations: 145,
        totalQualifiedUsd: 19,
        primaryToken: "USDC",
      },
      {
        chain: "base",
        chainName: "Base Mainnet",
        txHash: "0x4e7c9b7f98d8b2e3a1f05f29c7b6a12d5e7f890123456789abcdef0123456789",
        verified: false,
        replayDetected: true,
        reason: "Duplicate txHash on same chain detected in batch (anti-replay blocked).",
        totalQualifiedUsd: 0,
      },
    ],
  };
}

export function getSampleFinality() {
  return {
    service: "receiptproof-x402",
    sample: true,
    found: true,
    chain: "base",
    chainName: "Base Mainnet",
    chainId: 8453,
    txHash: "0x4e7c9b7f98d8b2e3a1f05f29c7b6a12d5e7f890123456789abcdef0123456789",
    txSucceeded: true,
    finalityGrade: "FINALIZED",
    blockNumber: 41289450,
    latestBlock: 41289594,
    confirmations: 145,
    recommendedFinalityBlocks: 12,
    blockTimestamp: "2026-12-11T12:15:00.000Z",
    gasUsed: 54120,
    totalStablecoinUsd: 19,
  };
}

function addressToTopic(addr) {
  return `0x000000000000000000000000${String(addr).trim().toLowerCase().slice(2)}`;
}

function formatAtomic6(atomicBigInt) {
  const neg = atomicBigInt < 0n;
  const abs = neg ? -atomicBigInt : atomicBigInt;
  const whole = abs / 1_000_000n;
  const frac = (abs % 1_000_000n).toString().padStart(6, "0");
  return `${neg ? "-" : ""}${whole}.${frac}`;
}

function deterministicHex(seed, index, bytes = 32) {
  return `0x${crypto
    .createHash("sha256")
    .update(`${seed}:${index}`)
    .digest("hex")
    .slice(0, bytes * 2)}`;
}

const IMPORTER_CATEGORIES = [
  "valid_finalized",
  "duplicate_log_index",
  "pending_unfinalized",
  "wrong_network_chain",
  "wrong_token_contract",
  "precision_decimal_drift",
  "zero_value_or_reverted",
  "multi_transfer_split_tx",
];

export function validateImporterSuiteParams({ count = 24, category = "all", seed = "base-usdc-v1", submissions = null } = {}) {
  if (count !== undefined && count !== null && count !== "") {
    const n = Number(count);
    if (!Number.isInteger(n) || n < 1 || n > 240) {
      return "Invalid count: must be an integer between 1 and 240.";
    }
  }
  if (category && category !== "all" && !IMPORTER_CATEGORIES.includes(String(category))) {
    return `Invalid category '${category}'. Supported: all, ${IMPORTER_CATEGORIES.join(", ")}`;
  }
  if (seed !== undefined && String(seed).length > 64) {
    return "Invalid seed: max 64 characters.";
  }
  if (submissions !== null && submissions !== undefined && !Array.isArray(submissions)) {
    return "Invalid submissions: expected an array of { caseId, accepted, atomicAmount }.";
  }
  return null;
}

export function generateImporterSuite({
  count = 24,
  seed = "base-usdc-v1",
  category = "all",
  submissions = null,
} = {}) {
  const err = validateImporterSuiteParams({ count, seed, category, submissions });
  if (err) throw new Error(err);

  const n = Number(count || 24);
  const cleanSeed = String(seed || "base-usdc-v1").trim();
  const baseUsdc = EVM_PAYMENT_CHAINS.base.tokens.USDC.address.toLowerCase();
  const polygonUsdc = EVM_PAYMENT_CHAINS.polygon.tokens.USDC.address.toLowerCase();
  const spoofedToken = "0xdead00000000000000000000000000000000beef";
  const merchant = "0x240c74a953fc04fe8cd713c68b53e94d9b449f8c";
  const feeWallet = "0x9999999999999999999999999999999999999999";

  const cats = category === "all" ? IMPORTER_CATEGORIES : [category];
  const cases = [];
  let expectedAtomicTotal = 0n;
  let totalEventRows = 0;
  let acceptedCaseCount = 0;
  let rejectedCaseCount = 0;
  const summaryByCategory = {};

  for (let i = 0; i < n; i++) {
    const cat = cats[i % cats.length];
    const caseId = `case-${String(i + 1).padStart(3, "0")}`;
    const txHash = deterministicHex(cleanSeed, i * 11 + 1, 32);
    const payer = deterministicHex(cleanSeed, i * 11 + 2, 20);
    const blockNumber = 41300000 + i * 7;

    let expectedAccepted = false;
    let expectedAtomic = 0n;
    let expectedRejectReason = null;
    let events = [];

    if (cat === "valid_finalized") {
      const atomic = BigInt((1_000_000 + ((i % 25) + 1) * 500_000));
      expectedAccepted = true;
      expectedAtomic = atomic;
      events = [
        {
          rowId: `${caseId}-r1`,
          chainId: 8453,
          txHash,
          logIndex: 2,
          blockNumber,
          confirmations: 24,
          txStatus: "0x1",
          tokenAddress: baseUsdc,
          symbol: "USDC",
          decimals: 6,
          from: payer,
          to: merchant,
          rawAmount: atomic.toString(),
          idempotencyKey: `8453:${txHash}:2`,
        },
      ];
    } else if (cat === "duplicate_log_index") {
      const atomic = 19_000_000n;
      expectedAccepted = true;
      expectedAtomic = atomic;
      expectedRejectReason = "duplicate_row_ignored_on_second_delivery";
      const baseRow = {
        chainId: 8453,
        txHash,
        logIndex: 4,
        blockNumber,
        confirmations: 32,
        txStatus: "0x1",
        tokenAddress: baseUsdc,
        symbol: "USDC",
        decimals: 6,
        from: payer,
        to: merchant,
        rawAmount: atomic.toString(),
        idempotencyKey: `8453:${txHash}:4`,
      };
      events = [
        { rowId: `${caseId}-r1`, ...baseRow, expectedRowAccepted: true },
        { rowId: `${caseId}-r2`, ...baseRow, expectedRowAccepted: false, duplicateOf: `${caseId}-r1` },
      ];
    } else if (cat === "pending_unfinalized") {
      expectedAccepted = false;
      expectedRejectReason = "unfinalized_or_pending";
      events = [
        {
          rowId: `${caseId}-r1`,
          chainId: 8453,
          txHash,
          logIndex: 1,
          blockNumber: null,
          confirmations: 0,
          txStatus: null,
          tokenAddress: baseUsdc,
          symbol: "USDC",
          decimals: 6,
          from: payer,
          to: merchant,
          rawAmount: "5000000",
          idempotencyKey: `8453:${txHash}:1`,
        },
      ];
    } else if (cat === "wrong_network_chain") {
      expectedAccepted = false;
      expectedRejectReason = "wrong_network_chain";
      events = [
        {
          rowId: `${caseId}-r1`,
          chainId: 137,
          txHash,
          logIndex: 3,
          blockNumber,
          confirmations: 40,
          txStatus: "0x1",
          tokenAddress: polygonUsdc,
          symbol: "USDC",
          decimals: 6,
          from: payer,
          to: merchant,
          rawAmount: "19000000",
          idempotencyKey: `137:${txHash}:3`,
        },
      ];
    } else if (cat === "wrong_token_contract") {
      expectedAccepted = false;
      expectedRejectReason = "spoofed_token_contract";
      events = [
        {
          rowId: `${caseId}-r1`,
          chainId: 8453,
          txHash,
          logIndex: 0,
          blockNumber,
          confirmations: 18,
          txStatus: "0x1",
          tokenAddress: spoofedToken,
          symbol: "USDC",
          decimals: 6,
          from: payer,
          to: merchant,
          rawAmount: "59000000",
          idempotencyKey: `8453:${txHash}:0`,
        },
      ];
    } else if (cat === "precision_decimal_drift") {
      expectedAccepted = true;
      expectedAtomic = 300_000n;
      events = [
        {
          rowId: `${caseId}-r1`,
          chainId: 8453,
          txHash,
          logIndex: 1,
          blockNumber,
          confirmations: 20,
          txStatus: "0x1",
          tokenAddress: baseUsdc,
          symbol: "USDC",
          decimals: 6,
          from: payer,
          to: merchant,
          rawAmount: "100000",
          idempotencyKey: `8453:${txHash}:1`,
        },
        {
          rowId: `${caseId}-r2`,
          chainId: 8453,
          txHash,
          logIndex: 2,
          blockNumber,
          confirmations: 20,
          txStatus: "0x1",
          tokenAddress: baseUsdc,
          symbol: "USDC",
          decimals: 6,
          from: payer,
          to: merchant,
          rawAmount: "200000",
          idempotencyKey: `8453:${txHash}:2`,
        },
      ];
    } else if (cat === "zero_value_or_reverted") {
      expectedAccepted = false;
      expectedRejectReason = "reverted_or_zero_amount";
      events = [
        {
          rowId: `${caseId}-r1`,
          chainId: 8453,
          txHash,
          logIndex: 0,
          blockNumber,
          confirmations: 15,
          txStatus: "0x0",
          tokenAddress: baseUsdc,
          symbol: "USDC",
          decimals: 6,
          from: payer,
          to: merchant,
          rawAmount: "19000000",
          idempotencyKey: `8453:${txHash}:0`,
        },
      ];
    } else if (cat === "multi_transfer_split_tx") {
      expectedAccepted = true;
      expectedAtomic = 19_000_000n;
      events = [
        {
          rowId: `${caseId}-r1`,
          chainId: 8453,
          txHash,
          logIndex: 2,
          blockNumber,
          confirmations: 22,
          txStatus: "0x1",
          tokenAddress: baseUsdc,
          symbol: "USDC",
          decimals: 6,
          from: payer,
          to: merchant,
          rawAmount: "19000000",
          idempotencyKey: `8453:${txHash}:2`,
          expectedRowAccepted: true,
        },
        {
          rowId: `${caseId}-r2`,
          chainId: 8453,
          txHash,
          logIndex: 3,
          blockNumber,
          confirmations: 22,
          txStatus: "0x1",
          tokenAddress: baseUsdc,
          symbol: "USDC",
          decimals: 6,
          from: payer,
          to: feeWallet,
          rawAmount: "500000",
          idempotencyKey: `8453:${txHash}:3`,
          expectedRowAccepted: false,
        },
      ];
    }

    expectedAtomicTotal += expectedAtomic;
    totalEventRows += events.length;
    if (expectedAccepted) acceptedCaseCount++;
    else rejectedCaseCount++;
    summaryByCategory[cat] = (summaryByCategory[cat] || 0) + 1;

    cases.push({
      caseId,
      category: cat,
      targetChainId: 8453,
      targetToken: baseUsdc,
      targetRecipient: merchant,
      expectedAccepted,
      expectedAtomicAmount: expectedAtomic.toString(),
      expectedDecimalAmount: formatAtomic6(expectedAtomic),
      expectedRejectReason,
      events,
    });
  }

  let grading = null;
  if (Array.isArray(submissions) && submissions.length > 0) {
    const byId = new Map(cases.map((c) => [c.caseId, c]));
    let passedCount = 0;
    const failedCases = [];
    for (const sub of submissions) {
      const target = byId.get(String(sub?.caseId || ""));
      if (!target) {
        failedCases.push({ caseId: sub?.caseId || null, reason: "unknown_case_id" });
        continue;
      }
      const subAccepted = Boolean(sub.accepted);
      const subAtomic = String(sub.atomicAmount ?? (subAccepted ? target.expectedAtomicAmount : "0"));
      if (subAccepted === target.expectedAccepted && subAtomic === target.expectedAtomicAmount) {
        passedCount++;
      } else {
        failedCases.push({
          caseId: target.caseId,
          category: target.category,
          expected: { accepted: target.expectedAccepted, atomicAmount: target.expectedAtomicAmount },
          actual: { accepted: subAccepted, atomicAmount: subAtomic },
        });
      }
    }
    grading = {
      gradedCount: submissions.length,
      passedCount,
      failedCount: failedCases.length,
      accuracyPct: Number(((passedCount / submissions.length) * 100).toFixed(2)),
      failedCases: failedCases.slice(0, 25),
    };
  }

  return {
    service: "receiptproof-x402",
    suiteVersion: "base-usdc-importer-v1",
    seed: cleanSeed,
    categoryFilter: category,
    caseCount: cases.length,
    totalEventRows,
    acceptedCaseCount,
    rejectedCaseCount,
    expectedAtomicTotal: expectedAtomicTotal.toString(),
    expectedDecimalTotal: formatAtomic6(expectedAtomicTotal),
    summaryByCategory,
    grading,
    suiteSha256: sha256({ cleanSeed, n, category, expectedAtomicTotal: expectedAtomicTotal.toString() }),
    cases,
    generatedAt: new Date().toISOString(),
  };
}

export function getSampleImporterSuite() {
  const full = generateImporterSuite({ count: 8, seed: "base-usdc-sample", category: "all" });
  return {
    ...full,
    sample: true,
    note: "Free 8-case preview (1 per adversarial failure mode). Paid /api/receipt/importer-suite ($0.005 Base USDC) supports up to 240 cases & grades importer submissions.",
  };
}

export function validateDuplicateCheckParams({ txHash = "", sender = "", recipient = "", amountUsd = null, amountAtomic = "", lookbackBlocks = 1500 } = {}) {
  const hasHash = Boolean(String(txHash || "").trim());
  const hasSender = Boolean(String(sender || "").trim());
  const hasRecipient = Boolean(String(recipient || "").trim());

  if (!hasHash && !hasSender && !hasRecipient) {
    return "Provide txHash, or at least one of sender / recipient to scan Base USDC transfers.";
  }
  if (hasHash && !isValidTxHash(txHash)) {
    return "Invalid txHash: expected 0x followed by 64 hex characters.";
  }
  if (hasSender && !isValidAddress(sender)) {
    return "Invalid sender address: expected 0x followed by 40 hex characters.";
  }
  if (hasRecipient && !isValidAddress(recipient)) {
    return "Invalid recipient address: expected 0x followed by 40 hex characters.";
  }
  if (amountUsd !== null && amountUsd !== undefined && amountUsd !== "") {
    const n = Number(amountUsd);
    if (!Number.isFinite(n) || n < 0 || n > 1_000_000_000) {
      return "Invalid amountUsd: must be a non-negative number.";
    }
  }
  if (amountAtomic !== undefined && amountAtomic !== null && amountAtomic !== "") {
    if (!/^\d+$/.test(String(amountAtomic).trim())) {
      return "Invalid amountAtomic: expected non-negative integer string.";
    }
  }
  if (lookbackBlocks !== undefined && lookbackBlocks !== null && lookbackBlocks !== "") {
    const lb = Number(lookbackBlocks);
    if (!Number.isInteger(lb) || lb < 1 || lb > 10_000) {
      return "Invalid lookbackBlocks: must be an integer between 1 and 10000.";
    }
  }
  return null;
}

export async function checkDuplicateBaseUsdcPayment(
  { txHash = "", sender = "", recipient = "", amountUsd = null, amountAtomic = "", lookbackBlocks = 1500 } = {},
  fetcher = fetch
) {
  const err = validateDuplicateCheckParams({ txHash, sender, recipient, amountUsd, amountAtomic, lookbackBlocks });
  if (err) throw new Error(err);

  const baseConfig = EVM_PAYMENT_CHAINS.base;
  const baseUsdc = baseConfig.tokens.USDC.address.toLowerCase();
  const cleanHash = String(txHash || "").trim().toLowerCase();
  let filterFrom = sender ? sender.trim().toLowerCase() : "";
  let filterTo = recipient ? recipient.trim().toLowerCase() : "";
  let targetAtomic = amountAtomic ? BigInt(String(amountAtomic).trim()) : null;
  if (targetAtomic === null && amountUsd !== null && amountUsd !== undefined && amountUsd !== "") {
    targetAtomic = BigInt(Math.round(Number(amountUsd) * 1_000_000));
  }

  const latestHexCall = await rpcCallWithFailover(baseConfig, "eth_blockNumber", [], fetcher);
  const latestBlock = parseHexInt(latestHexCall.result);
  const lb = Number(lookbackBlocks || 1500);

  let fromBlock = Math.max(0, latestBlock - lb);
  let toBlock = latestBlock;
  let sourceReceipt = null;

  if (cleanHash) {
    const receiptCall = await rpcCallWithFailover(baseConfig, "eth_getTransactionReceipt", [cleanHash], fetcher);
    const receipt = receiptCall.result;
    if (!receipt) {
      return {
        service: "receiptproof-x402",
        chain: "base",
        chainId: 8453,
        found: false,
        isDuplicate: false,
        duplicateRisk: "NOT_FOUND",
        txHash: cleanHash,
        matchCount: 0,
        uniqueTxCount: 0,
        totalSettledUsd: 0,
        matches: [],
        reason: "Transaction receipt not found on Base Mainnet.",
        checkedAt: new Date().toISOString(),
      };
    }
    const { stablecoinTransfers } = decodeReceiptTransfers(receipt, baseConfig);
    const usdcTransfer = stablecoinTransfers.find((t) => t.contract === baseUsdc) || stablecoinTransfers[0] || null;
    if (!usdcTransfer) {
      return {
        service: "receiptproof-x402",
        chain: "base",
        chainId: 8453,
        found: true,
        isDuplicate: false,
        duplicateRisk: "NO_USDC_TRANSFER",
        txHash: cleanHash,
        matchCount: 0,
        uniqueTxCount: 0,
        totalSettledUsd: 0,
        matches: [],
        reason: "Transaction has no Base USDC Transfer logs.",
        checkedAt: new Date().toISOString(),
      };
    }
    if (!filterFrom) filterFrom = usdcTransfer.from;
    if (!filterTo) filterTo = usdcTransfer.to;
    if (targetAtomic === null) targetAtomic = BigInt(usdcTransfer.rawAmount);

    const txBlk = parseHexInt(receipt.blockNumber);
    const half = Math.max(100, Math.floor(lb / 2));
    fromBlock = Math.max(0, txBlk - half);
    toBlock = Math.min(latestBlock, txBlk + half);
    sourceReceipt = {
      txHash: cleanHash,
      blockNumber: txBlk,
      from: usdcTransfer.from,
      to: usdcTransfer.to,
      rawAmount: usdcTransfer.rawAmount,
      amountUsd: usdcTransfer.amountFormatted,
    };
  }

  const topics = [
    TRANSFER_TOPIC,
    filterFrom ? addressToTopic(filterFrom) : null,
    filterTo ? addressToTopic(filterTo) : null,
  ];
  while (topics.length > 1 && topics[topics.length - 1] === null) topics.pop();

  const logsCall = await rpcCallWithFailover(
    baseConfig,
    "eth_getLogs",
    [
      {
        address: baseUsdc,
        fromBlock: `0x${fromBlock.toString(16)}`,
        toBlock: `0x${toBlock.toString(16)}`,
        topics,
      },
    ],
    fetcher,
    5500
  );

  const rawLogs = Array.isArray(logsCall.result) ? logsCall.result : [];
  const matches = [];
  for (const log of rawLogs) {
    const t = log.topics || [];
    if (t.length < 3) continue;
    const rawAmt = parseHexBigInt(log.data || "0x0");
    if (targetAtomic !== null && rawAmt !== targetAtomic) continue;
    const tx = String(log.transactionHash || "").toLowerCase();
    const logIdx = parseHexInt(log.logIndex || "0x0");
    const blk = parseHexInt(log.blockNumber || "0x0");
    matches.push({
      txHash: tx,
      blockNumber: blk,
      logIndex: logIdx,
      from: topicToAddress(t[1]),
      to: topicToAddress(t[2]),
      rawAmount: rawAmt.toString(),
      amountUsd: Number(formatAtomic6(rawAmt)),
      idempotencyKey: `8453:${tx}:${logIdx}`,
      explorerUrl: `${baseConfig.explorer}${tx}`,
    });
  }

  const uniqueTxHashes = [...new Set(matches.map((m) => m.txHash))];
  const totalSettledAtomic = matches.reduce((acc, m) => acc + BigInt(m.rawAmount), 0n);
  const isDuplicate = uniqueTxHashes.length > 1;
  const duplicateRisk = isDuplicate
    ? "DUPLICATE_DETECTED"
    : uniqueTxHashes.length === 1
    ? "SINGLE_SETTLEMENT"
    : "NONE";

  const payload = {
    service: "receiptproof-x402",
    chain: "base",
    chainId: 8453,
    found: matches.length > 0,
    isDuplicate,
    duplicateRisk,
    sourceReceipt,
    query: {
      txHash: cleanHash || null,
      sender: filterFrom || null,
      recipient: filterTo || null,
      targetAtomic: targetAtomic !== null ? targetAtomic.toString() : null,
      targetUsd: targetAtomic !== null ? Number(formatAtomic6(targetAtomic)) : null,
      scannedBlockRange: { fromBlock, toBlock, span: toBlock - fromBlock + 1 },
    },
    matchCount: matches.length,
    uniqueTxCount: uniqueTxHashes.length,
    uniqueTxHashes,
    totalSettledAtomic: totalSettledAtomic.toString(),
    totalSettledUsd: Number(formatAtomic6(totalSettledAtomic)),
    matches: matches.slice(0, 50),
    rpcUsed: logsCall.rpcUsed,
    checkedAt: new Date().toISOString(),
  };

  payload.traceReceipt = sha256({
    chainId: 8453,
    uniqueTxHashes,
    totalSettledAtomic: payload.totalSettledAtomic,
    fromBlock,
    toBlock,
  });
  return payload;
}

export function getSampleDuplicateCheck() {
  const tx1 = "0x4e7c9b7f98d8b2e3a1f05f29c7b6a12d5e7f890123456789abcdef0123456789";
  const tx2 = "0x8b1a2c3d4e5f67890123456789abcdef0123456789abcdef0123456789abcdef";
  const sender = "0x171d8021b98c53dcbb3c9c30cbbbeb1b01850fca";
  const recipient = "0x240c74a953fc04fe8cd713c68b53e94d9b449f8c";
  return {
    service: "receiptproof-x402",
    sample: true,
    chain: "base",
    chainId: 8453,
    found: true,
    isDuplicate: true,
    duplicateRisk: "DUPLICATE_DETECTED",
    query: {
      txHash: tx1,
      sender,
      recipient,
      targetAtomic: "19000000",
      targetUsd: 19,
      scannedBlockRange: { fromBlock: 41288700, toBlock: 41290200, span: 1501 },
    },
    matchCount: 2,
    uniqueTxCount: 2,
    uniqueTxHashes: [tx1, tx2],
    totalSettledAtomic: "38000000",
    totalSettledUsd: 38,
    matches: [
      { txHash: tx1, blockNumber: 41289450, logIndex: 3, from: sender, to: recipient, rawAmount: "19000000", amountUsd: 19, idempotencyKey: `8453:${tx1}:3` },
      { txHash: tx2, blockNumber: 41289462, logIndex: 1, from: sender, to: recipient, rawAmount: "19000000", amountUsd: 19, idempotencyKey: `8453:${tx2}:1` },
    ],
    traceReceipt: "a7c2e1f9b03847d6c5e1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f7",
  };
}
