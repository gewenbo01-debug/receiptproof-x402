/**
 * Shared HTTP router for Vercel Serverless (api/index.js) and local Node server (server.js).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CANONICAL_URL,
  PAY_TO_ADDRESS,
  PRICING,
  RECEIPTPROOF_GUIDES,
  SERVICE_ID,
  SERVICE_NAME,
  SERVICE_VERSION,
} from "./config.js";
import { buildLlmsTxt, buildOpenApiSpec, buildX402Catalog } from "./discovery.js";
import { MCP_TOOLS, handleMcpRequest } from "./mcp.js";
import { renderBadgeSvg, renderGuidePage, renderHomePage, renderProofPage } from "./pages.js";
import {
  batchVerifyReceipts,
  checkDuplicateBaseUsdcPayment,
  checkTxFinality,
  generateImporterSuite,
  getSampleBatch,
  getSampleDuplicateCheck,
  getSampleFinality,
  getSampleImporterSuite,
  getSampleVerify,
  validateBatchParams,
  validateDuplicateCheckParams,
  validateImporterSuiteParams,
  validateVerifyParams,
  verifyStablecoinReceipt,
} from "./receiptEngine.js";
import {
  buildSampleZipBuffer,
  buildZipBuffer,
  getKitManifest,
  verifyKitToken,
  verifyOnChainStablecoinOrder,
} from "./txVerifier.js";
import {
  buildPaymentRequiredBody,
  encodeBase64Json,
  extractPaymentHeader,
  verifyAndSettleX402,
} from "./x402.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, "..", "public");

function corsHeaders(extra = {}) {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, PAYMENT-SIGNATURE, X-PAYMENT, Authorization",
    "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE, X-PAYMENT-RESPONSE",
    ...extra,
  };
}

function sendRaw(req, res, statusCode, body, headers = {}) {
  res.writeHead(statusCode, corsHeaders(headers));
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  res.end(body);
}

function sendJson(req, res, statusCode, data, extraHeaders = {}) {
  sendRaw(req, res, statusCode, JSON.stringify(data, null, 2), {
    "Content-Type": "application/json; charset=utf-8",
    ...extraHeaders,
  });
}

function sendHtml(req, res, statusCode, html) {
  sendRaw(req, res, statusCode, html, {
    "Content-Type": "text/html; charset=utf-8",
  });
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

function getBaseUrl(req) {
  const host = req.headers["x-forwarded-host"] || req.headers.host || "";
  if (host.includes("receipt.psyverse.fun")) return CANONICAL_URL;
  if (!host) return CANONICAL_URL;
  const proto =
    req.headers["x-forwarded-proto"] ||
    (host.startsWith("127.0.0.1") || host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

async function handlePaidX402Route({
  req,
  res,
  baseUrl,
  amountAtomic,
  description,
  bazaarMeta,
  validateInput,
  runner,
}) {
  const resourceUrl = `${baseUrl}${new URL(req.url, baseUrl).pathname}`;
  const paymentPayload = extractPaymentHeader(req.headers);

  if (!paymentPayload) {
    const body = buildPaymentRequiredBody({ amountAtomic, resourceUrl, description, bazaarMeta });
    return sendJson(req, res, 402, body, { "PAYMENT-REQUIRED": encodeBase64Json(body) });
  }

  const inputError = validateInput ? validateInput() : null;
  if (inputError) {
    return sendJson(req, res, 400, { error: inputError });
  }

  const settled = await verifyAndSettleX402({
    paymentPayload,
    amountAtomic,
    resourceUrl,
    description,
  });

  if (!settled.ok) {
    const body = {
      ...buildPaymentRequiredBody({ amountAtomic, resourceUrl, description, bazaarMeta }),
      verificationFailedReason: settled.reason,
    };
    return sendJson(req, res, 402, body, { "PAYMENT-REQUIRED": encodeBase64Json(body) });
  }

  const result = await runner();
  const receiptHeader = encodeBase64Json({
    success: true,
    payer: settled.payer,
    settlement: settled.settlement,
  });
  return sendJson(
    req,
    res,
    200,
    { ...result, x402_settlement: settled.settlement },
    { "PAYMENT-RESPONSE": receiptHeader, "X-PAYMENT-RESPONSE": receiptHeader }
  );
}

export async function routeRequest(req, res) {
  if (req.method === "OPTIONS") {
    res.writeHead(204, corsHeaders());
    res.end();
    return;
  }

  const baseUrl = getBaseUrl(req);
  const parsedUrl = new URL(req.url, baseUrl);
  const pathname = parsedUrl.pathname;

  try {
    if (pathname === "/" && (req.method === "GET" || req.method === "HEAD")) {
      return sendHtml(req, res, 200, renderHomePage(baseUrl));
    }

    if (pathname.startsWith("/guides/") && (req.method === "GET" || req.method === "HEAD")) {
      const slug = pathname.replace("/guides/", "").replace(/\/$/, "");
      const guide = RECEIPTPROOF_GUIDES.find((g) => g.slug === slug);
      if (!guide) return sendJson(req, res, 404, { error: "Guide not found" });
      return sendHtml(req, res, 200, renderGuidePage(guide, baseUrl));
    }

    if ((pathname === "/proof" || pathname === "/report") && (req.method === "GET" || req.method === "HEAD")) {
      const chain = parsedUrl.searchParams.get("chain") || "base";
      const txHash = parsedUrl.searchParams.get("txHash") || parsedUrl.searchParams.get("tx") || "";
      let proof;
      if (!txHash) {
        proof = getSampleVerify();
      } else {
        const err = validateVerifyParams({ chain, txHash });
        proof = err
          ? { found: false, verified: false, error: err, txHash }
          : await verifyStablecoinReceipt({ chain, txHash }).catch(() => getSampleVerify());
      }
      return sendHtml(req, res, proof?.found ? 200 : 404, renderProofPage(proof, baseUrl));
    }

    if (pathname === "/badge.svg" && (req.method === "GET" || req.method === "HEAD")) {
      const chain = parsedUrl.searchParams.get("chain") || "Base";
      const status = parsedUrl.searchParams.get("status") || "VERIFIED";
      const amount = parsedUrl.searchParams.get("amount") || "$19 USDC";
      return sendRaw(req, res, 200, renderBadgeSvg({ chain, status, amount }), {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "public, max-age=300",
      });
    }

    if (pathname === "/icon.svg" && (req.method === "GET" || req.method === "HEAD")) {
      const buf = fs.readFileSync(path.join(PUBLIC_DIR, "icon.svg"));
      return sendRaw(req, res, 200, buf, { "Content-Type": "image/svg+xml; charset=utf-8" });
    }

    if (pathname === "/og.png" && (req.method === "GET" || req.method === "HEAD")) {
      const ogPath = path.join(PUBLIC_DIR, "og.png");
      if (fs.existsSync(ogPath)) {
        const buf = fs.readFileSync(ogPath);
        return sendRaw(req, res, 200, buf, { "Content-Type": "image/png" });
      }
      return sendJson(req, res, 404, { error: "og.png not generated yet" });
    }

    if (pathname === "/robots.txt" && (req.method === "GET" || req.method === "HEAD")) {
      return sendRaw(req, res, 200, `User-agent: *\nAllow: /\nSitemap: ${baseUrl}/sitemap.xml\n`, {
        "Content-Type": "text/plain; charset=utf-8",
      });
    }

    if (pathname === "/sitemap.xml" && (req.method === "GET" || req.method === "HEAD")) {
      const urls = [
        `${baseUrl}/`,
        `${baseUrl}/proof`,
        ...RECEIPTPROOF_GUIDES.map((g) => `${baseUrl}/guides/${g.slug}`),
      ];
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
        .map((u) => `  <url><loc>${u}</loc></url>`)
        .join("\n")}\n</urlset>\n`;
      return sendRaw(req, res, 200, xml, { "Content-Type": "application/xml; charset=utf-8" });
    }

    if (pathname === "/llms.txt" && (req.method === "GET" || req.method === "HEAD")) {
      return sendRaw(req, res, 200, buildLlmsTxt(baseUrl), { "Content-Type": "text/plain; charset=utf-8" });
    }

    if (pathname === "/openapi.json" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, buildOpenApiSpec(baseUrl));
    }

    if (
      (pathname === "/.well-known/x402" || pathname === "/.well-known/x402.json" || pathname === "/api/x402/catalog") &&
      (req.method === "GET" || req.method === "HEAD")
    ) {
      return sendJson(req, res, 200, buildX402Catalog(baseUrl));
    }

    if (pathname === "/.well-known/mcp.json" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, {
        $schema: "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json",
        name: "io.github.gewenbo01-debug/receiptproof-x402",
        title: SERVICE_NAME,
        version: SERVICE_VERSION,
        description: "Zero-key 5-chain USDC/USDT receipt proof, batch reconciliation & finality oracle.",
        url: baseUrl,
        remotes: [{ type: "streamable-http", url: `${baseUrl}/mcp` }],
      });
    }

    if (pathname === "/api/health" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, {
        status: "ok",
        service: SERVICE_ID,
        version: SERVICE_VERSION,
        payTo: PAY_TO_ADDRESS,
        ens: "gewenbo.eth",
        network: "eip155:8453",
        chainsSupported: ["base", "arbitrum", "polygon", "ethereum", "optimism"],
        timestamp: new Date().toISOString(),
      });
    }

    if (pathname === "/api/sample/verify" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, getSampleVerify());
    }

    if (pathname === "/api/sample/batch" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, getSampleBatch());
    }

    if (pathname === "/api/sample/finality" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, getSampleFinality());
    }

    if (pathname === "/api/sample/importer-suite" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, getSampleImporterSuite());
    }

    if (pathname === "/api/sample/duplicate-check" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, getSampleDuplicateCheck());
    }

    if (pathname === "/api/kit-manifest" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, getKitManifest());
    }

    if (pathname === "/api/sample-kit" && (req.method === "GET" || req.method === "HEAD")) {
      const zip = buildSampleZipBuffer();
      return sendRaw(req, res, 200, zip, {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="receiptproof-sample-kit.zip"',
        "Content-Length": String(zip.length),
      });
    }

    if (pathname === "/api/preview" && (req.method === "GET" || req.method === "HEAD")) {
      const chain = parsedUrl.searchParams.get("chain") || "base";
      const txHash = parsedUrl.searchParams.get("txHash") || parsedUrl.searchParams.get("tx") || "";
      if (!txHash.trim()) {
        return sendJson(req, res, 200, getSampleVerify());
      }
      const err = validateVerifyParams({ chain, txHash });
      if (err) return sendJson(req, res, 400, { error: err });
      const data = await verifyStablecoinReceipt({ chain, txHash });
      return sendJson(req, res, data.found ? 200 : 404, data);
    }

    if (pathname === "/api/verify-tx" && req.method === "POST") {
      const body = await readJsonBody(req);
      const result = await verifyOnChainStablecoinOrder({
        chain: body.chain || "base",
        txHash: body.txHash || "",
      });
      return sendJson(req, res, result.status, result);
    }

    if (pathname === "/api/download-kit" && (req.method === "GET" || req.method === "HEAD")) {
      const token = parsedUrl.searchParams.get("token") || "";
      const check = verifyKitToken(token);
      if (!check.valid) return sendJson(req, res, 401, { error: check.reason });
      const zip = buildZipBuffer();
      return sendRaw(req, res, 200, zip, {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="receiptproof-verifier-kit-v1.0.zip"',
        "Content-Length": String(zip.length),
      });
    }

    if (pathname === "/api/receipt/verify") {
      const body = req.method === "POST" ? await readJsonBody(req) : {};
      const params = {
        chain: parsedUrl.searchParams.get("chain") ?? body.chain ?? "base",
        txHash: parsedUrl.searchParams.get("txHash") ?? parsedUrl.searchParams.get("tx") ?? body.txHash ?? "",
        recipient: parsedUrl.searchParams.get("recipient") ?? body.recipient ?? "",
        sender: parsedUrl.searchParams.get("sender") ?? body.sender ?? "",
        token: parsedUrl.searchParams.get("token") ?? body.token ?? "",
        tokenAddress: parsedUrl.searchParams.get("tokenAddress") ?? body.tokenAddress ?? "",
        minAmountUsd: parsedUrl.searchParams.get("minAmountUsd") ?? body.minAmountUsd ?? 0,
        minConfirmations: parsedUrl.searchParams.get("minConfirmations") ?? body.minConfirmations ?? 1,
      };
      return handlePaidX402Route({
        req,
        res,
        baseUrl,
        amountAtomic: PRICING.verifyAtomic,
        description: "5-chain USDC/USDT transfer receipt evidence & anti-replay key ($0.003 Base USDC)",
        bazaarMeta: {
          queryParams: {
            chain: "base",
            txHash: "0x4e7c9b7f98d8b2e3a1f05f29c7b6a12d5e7f890123456789abcdef0123456789",
          },
          querySchema: {
            type: "object",
            properties: {
              chain: { type: "string", enum: ["base", "arbitrum", "polygon", "ethereum", "optimism"] },
              txHash: { type: "string", description: "0x-prefixed 64-hex transaction hash" },
              recipient: { type: "string", description: "Optional expected recipient 0x address" },
              minAmountUsd: { type: "number", description: "Optional minimum USD amount" },
            },
            required: ["txHash"],
          },
          outputExample: getSampleVerify(),
        },
        validateInput: () => validateVerifyParams(params),
        runner: () => verifyStablecoinReceipt(params),
      });
    }

    if (pathname === "/api/receipt/batch") {
      const body = req.method === "POST" ? await readJsonBody(req) : {};
      const rawHashes = parsedUrl.searchParams.get("txHashes");
      const items = Array.isArray(body.items)
        ? body.items
        : rawHashes
        ? rawHashes.split(",").map((s) => s.trim()).filter(Boolean)
        : [];
      const params = {
        items,
        defaultChain: parsedUrl.searchParams.get("chain") ?? body.defaultChain ?? body.chain ?? "base",
        recipient: parsedUrl.searchParams.get("recipient") ?? body.recipient ?? "",
        minAmountUsd: parsedUrl.searchParams.get("minAmountUsd") ?? body.minAmountUsd ?? 0,
        minConfirmations: parsedUrl.searchParams.get("minConfirmations") ?? body.minConfirmations ?? 1,
      };
      return handlePaidX402Route({
        req,
        res,
        baseUrl,
        amountAtomic: PRICING.batchAtomic,
        description: "Batch verify up to 10 USDC/USDT receipts with replay detection ($0.005 Base USDC)",
        bazaarMeta: {
          queryParams: {
            chain: "base",
            txHashes: "0x4e7c9b7f98d8b2e3a1f05f29c7b6a12d5e7f890123456789abcdef0123456789",
          },
          querySchema: {
            type: "object",
            properties: {
              chain: { type: "string" },
              txHashes: { type: "string", description: "Comma-separated 0x txHashes (up to 10)" },
              recipient: { type: "string" },
              minAmountUsd: { type: "number" },
            },
          },
          outputExample: getSampleBatch(),
        },
        validateInput: () => validateBatchParams(params),
        runner: () => batchVerifyReceipts(params),
      });
    }

    if (pathname === "/api/receipt/finality") {
      const body = req.method === "POST" ? await readJsonBody(req) : {};
      const params = {
        chain: parsedUrl.searchParams.get("chain") ?? body.chain ?? "base",
        txHash: parsedUrl.searchParams.get("txHash") ?? parsedUrl.searchParams.get("tx") ?? body.txHash ?? "",
      };
      return handlePaidX402Route({
        req,
        res,
        baseUrl,
        amountAtomic: PRICING.finalityAtomic,
        description: "EVM tx finality grade, confirmations & block timestamp oracle ($0.002 Base USDC)",
        bazaarMeta: {
          queryParams: {
            chain: "base",
            txHash: "0x4e7c9b7f98d8b2e3a1f05f29c7b6a12d5e7f890123456789abcdef0123456789",
          },
          querySchema: {
            type: "object",
            properties: {
              chain: { type: "string", enum: ["base", "arbitrum", "polygon", "ethereum", "optimism"] },
              txHash: { type: "string" },
            },
            required: ["txHash"],
          },
          outputExample: getSampleFinality(),
        },
        validateInput: () => validateVerifyParams(params),
        runner: () => checkTxFinality(params),
      });
    }

    if (pathname === "/api/receipt/importer-suite") {
      const body = req.method === "POST" ? await readJsonBody(req) : {};
      const rawCount = parsedUrl.searchParams.get("count") ?? body.count;
      const params = {
        count: rawCount !== undefined && rawCount !== null && rawCount !== "" ? Number(rawCount) : 24,
        category: parsedUrl.searchParams.get("category") ?? body.category ?? "all",
        seed: parsedUrl.searchParams.get("seed") ?? body.seed ?? "base-usdc-v1",
        submissions: body.submissions ?? null,
      };
      const compactSample = getSampleImporterSuite();
      const compactExample = {
        service: compactSample.service,
        suiteVersion: compactSample.suiteVersion,
        caseCount: compactSample.caseCount,
        totalEventRows: compactSample.totalEventRows,
        expectedAtomicTotal: compactSample.expectedAtomicTotal,
        expectedDecimalTotal: compactSample.expectedDecimalTotal,
        suiteSha256: compactSample.suiteSha256,
      };
      return handlePaidX402Route({
        req,
        res,
        baseUrl,
        amountAtomic: PRICING.importerSuiteAtomic,
        description: "Base USDC receipt importer synthetic test suite up to 240 cases & grading ($0.005 Base USDC)",
        bazaarMeta: {
          method: req.method === "POST" ? "POST" : "GET",
          queryParams: {
            count: "24",
            category: "all",
            seed: "base-usdc-v1",
          },
          querySchema: {
            type: "object",
            properties: {
              count: { type: "integer", minimum: 1, maximum: 240 },
              category: { type: "string" },
              seed: { type: "string" },
            },
          },
          outputExample: compactExample,
        },
        validateInput: () => validateImporterSuiteParams(params),
        runner: () => generateImporterSuite(params),
      });
    }

    if (pathname === "/api/receipt/duplicate-check") {
      const body = req.method === "POST" ? await readJsonBody(req) : {};
      const rawLookback = parsedUrl.searchParams.get("lookbackBlocks") ?? body.lookbackBlocks;
      const params = {
        txHash: parsedUrl.searchParams.get("txHash") ?? parsedUrl.searchParams.get("tx") ?? body.txHash ?? "",
        sender: parsedUrl.searchParams.get("sender") ?? body.sender ?? "",
        recipient: parsedUrl.searchParams.get("recipient") ?? body.recipient ?? "",
        amountUsd: parsedUrl.searchParams.get("amountUsd") ?? body.amountUsd ?? null,
        amountAtomic: parsedUrl.searchParams.get("amountAtomic") ?? body.amountAtomic ?? "",
        lookbackBlocks: rawLookback !== undefined && rawLookback !== null && rawLookback !== "" ? Number(rawLookback) : 1500,
      };
      return handlePaidX402Route({
        req,
        res,
        baseUrl,
        amountAtomic: PRICING.duplicateCheckAtomic,
        description: "Base Mainnet duplicate USDC payment detector by txHash or sender/recipient/amount ($0.003 Base USDC)",
        bazaarMeta: {
          method: req.method === "POST" ? "POST" : "GET",
          queryParams: {
            txHash: "0x4e7c9b7f98d8b2e3a1f05f29c7b6a12d5e7f890123456789abcdef0123456789",
            lookbackBlocks: "1500",
          },
          querySchema: {
            type: "object",
            properties: {
              txHash: { type: "string" },
              sender: { type: "string" },
              recipient: { type: "string" },
              amountUsd: { type: "number" },
              lookbackBlocks: { type: "integer" },
            },
          },
          outputExample: getSampleDuplicateCheck(),
        },
        validateInput: () => validateDuplicateCheckParams(params),
        runner: () => checkDuplicateBaseUsdcPayment(params),
      });
    }

    if (pathname === "/mcp") {
      if (req.method === "GET" || req.method === "HEAD") {
        return sendJson(req, res, 200, {
          name: SERVICE_ID,
          transport: "streamable-http",
          protocolVersion: "2024-11-05",
          endpoint: `${baseUrl}/mcp`,
          tools: MCP_TOOLS,
        });
      }
      if (req.method === "POST") {
        const body = await readJsonBody(req);
        const result = await handleMcpRequest({ body, headers: req.headers, baseUrl });
        return sendJson(req, res, result.status, result.body);
      }
    }

    return sendJson(req, res, 404, { error: "Not found", path: pathname });
  } catch (err) {
    return sendJson(req, res, 500, { error: err.message });
  }
}
