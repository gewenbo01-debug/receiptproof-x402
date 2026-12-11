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
