/**
 * 5-Chain EVM USDC/USDT Transfer Receipt Verifier + HMAC-SHA256 Kit Token + Pure-Node ZIP Builder.
 */

import crypto from "node:crypto";
import { EVM_PAYMENT_CHAINS, LICENSE_SIGNING_SECRET, PAY_TO_ADDRESS, PRICING } from "./config.js";
import { buildSampleKitFiles, buildVerifierKitFiles } from "./kitFiles.js";
import { rpcCallWithFailover } from "./receiptEngine.js";

const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function buildZipBuffer(files = buildVerifierKitFiles(), rootDir = "receiptproof-verifier-kit/") {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(`${rootDir}${file.name}`, "utf8");
    const dataBuf = Buffer.from(file.content, "utf8");
    const crc = crc32(dataBuf);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x5421, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(dataBuf.length, 18);
    local.writeUInt32LE(dataBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x5421, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(dataBuf.length, 20);
    central.writeUInt32LE(dataBuf.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    localParts.push(local, dataBuf);
    centralParts.push(central);
    offset += local.length + dataBuf.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

export function buildSampleZipBuffer() {
  return buildZipBuffer(buildSampleKitFiles(), "receiptproof-sample-kit/");
}

export function getKitManifest() {
  const files = buildVerifierKitFiles();
  return {
    sku: "RECEIPTPROOF-KIT-V1",
    priceUsd: PRICING.kitUsd,
    totalFiles: files.length,
    totalBytes: files.reduce((acc, f) => acc + Buffer.byteLength(f.content, "utf8"), 0),
    files: files.map((f) => ({
      path: f.name,
      bytes: Buffer.byteLength(f.content, "utf8"),
      lines: f.content.split("\n").length,
    })),
  };
}

export function isValidTxHash(hash) {
  return typeof hash === "string" && /^0x[0-9a-fA-F]{64}$/.test(hash.trim());
}

export function issueKitToken({ payer, chain, tokenSymbol = "USDC", txHash, amountUsd }) {
  const payload = {
    sku: "RECEIPTPROOF-KIT-V1",
    payer: String(payer || "").toLowerCase(),
    chain,
    tokenSymbol,
    txHash: String(txHash || "").toLowerCase(),
    amountUsd,
    issuedAt: new Date().toISOString(),
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", LICENSE_SIGNING_SECRET).update(encoded).digest("base64url");
  return `RECEIPTPROOF-KIT.${encoded}.${sig}`;
}

export function verifyKitToken(token) {
  if (typeof token !== "string") return { valid: false, reason: "Missing token" };
  const parts = token.trim().split(".");
  if (parts.length !== 3 || parts[0] !== "RECEIPTPROOF-KIT") {
    return { valid: false, reason: "Invalid token prefix" };
  }
  const [, encoded, sig] = parts;
  const expectedSig = crypto.createHmac("sha256", LICENSE_SIGNING_SECRET).update(encoded).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: "Signature mismatch" };
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    return { valid: true, payload };
  } catch {
    return { valid: false, reason: "Malformed payload" };
  }
}

function topicToAddress(topic) {
  if (!topic || typeof topic !== "string" || topic.length < 42) return "";
  return `0x${topic.slice(-40).toLowerCase()}`;
}

export function matchStablecoinTransferFromReceipt(receipt, chainConfig, minUsd = PRICING.kitUsd) {
  if (!receipt || receipt.status !== "0x1") return null;
  const target = PAY_TO_ADDRESS.toLowerCase();
  const tokenMap = {};
  for (const [symbol, meta] of Object.entries(chainConfig.tokens || {})) {
    tokenMap[meta.address.toLowerCase()] = { symbol, decimals: meta.decimals };
  }

  for (const log of receipt.logs || []) {
    const tokenMeta = tokenMap[String(log.address || "").toLowerCase()];
    if (!tokenMeta) continue;
    const topics = log.topics || [];
    if (topics.length < 3 || String(topics[0]).toLowerCase() !== TRANSFER_TOPIC) continue;
    const to = topicToAddress(topics[2]);
    if (to !== target) continue;
    const rawAmount = BigInt(log.data || "0x0");
    const minAtomic = BigInt(minUsd) * 10n ** BigInt(tokenMeta.decimals);
    if (rawAmount >= minAtomic) {
      return {
        from: topicToAddress(topics[1]),
        to,
        tokenSymbol: tokenMeta.symbol,
        amountAtomic: rawAmount.toString(),
        amountUsd: Number(rawAmount) / 10 ** tokenMeta.decimals,
      };
    }
  }
  return null;
}

export async function verifyOnChainStablecoinOrder({ chain = "base", txHash, minUsd = PRICING.kitUsd, fetcher = fetch }) {
  const chainKey = String(chain || "base").toLowerCase();
  const chainConfig = EVM_PAYMENT_CHAINS[chainKey];
  if (!chainConfig) {
    return { ok: false, status: 400, error: `Unsupported chain: ${chain}. Use: ${Object.keys(EVM_PAYMENT_CHAINS).join(", ")}` };
  }
  if (!isValidTxHash(txHash)) {
    return { ok: false, status: 400, error: "Invalid transaction hash format (expected 0x + 64 hex chars)." };
  }

  const rpcCall = await rpcCallWithFailover(chainConfig, "eth_getTransactionReceipt", [txHash.trim()], fetcher);
  if (!rpcCall?.result) {
    return { ok: false, status: 404, error: `Transaction not found on ${chainConfig.name}.` };
  }
  const match = matchStablecoinTransferFromReceipt(rpcCall.result, chainConfig, minUsd);
  if (!match) {
    return {
      ok: false,
      status: 402,
      error: `No qualifying >= $${minUsd} USDC/USDT transfer to ${PAY_TO_ADDRESS} found in this transaction on ${chainConfig.name}.`,
    };
  }
  const token = issueKitToken({
    payer: match.from,
    chain: chainKey,
    tokenSymbol: match.tokenSymbol,
    txHash: txHash.trim(),
    amountUsd: match.amountUsd,
  });
  return {
    ok: true,
    status: 200,
    sku: "RECEIPTPROOF-KIT-V1",
    chain: chainConfig.name,
    explorerUrl: `${chainConfig.explorer}${txHash.trim()}`,
    ...match,
    token,
    downloadPath: `/api/download-kit?token=${encodeURIComponent(token)}`,
  };
}
