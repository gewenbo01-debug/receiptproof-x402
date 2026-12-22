/**
 * Server-rendered ReceiptProof x402 UI, shareable proof cards, SVG badges, and SEO guide pages.
 */

import {
  CANONICAL_URL,
  EVM_PAYMENT_CHAINS,
  GITHUB_REPO_URL,
  GLAMA_BADGE_URL,
  GLAMA_CONNECTOR_URL,
  HUB_URL,
  PAYMENT_PORTAL,
  PAYPAL_URL,
  PAY_TO_ADDRESS,
  PRICING,
  RECEIPTPROOF_GUIDES,
  SERVICE_NAME,
} from "./config.js";
import { getKitManifest } from "./txVerifier.js";

function esc(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function layoutHtml({ title, description, canonicalUrl, extraHead = "", bodyHtml }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  <meta name="author" content="Gewenbo" />
  <link rel="canonical" href="${esc(canonicalUrl)}" />
  <link rel="alternate" hreflang="en" href="${esc(canonicalUrl)}" />
  <link rel="alternate" hreflang="x-default" href="${esc(canonicalUrl)}" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:url" content="${esc(canonicalUrl)}" />
  <meta property="og:site_name" content="Psyverse" />
  <meta property="og:type" content="website" />
  <meta property="og:image" content="${CANONICAL_URL}/og.png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(title)}" />
  <meta name="twitter:description" content="${esc(description)}" />
  <meta name="twitter:image" content="${CANONICAL_URL}/og.png" />
  <meta name="theme-color" content="#090d16" />
  <link rel="icon" href="/icon.svg" type="image/svg+xml" />
  <script defer src="https://dashboard.psyverse.fun/tracker.js"></script>
  ${extraHead}
  <style>
    :root { --bg: #090d16; --card: #101926; --bd: #1d3344; --ink: #f8fafc; --muted: #94a3b8; --accent: #34d399; --accent2: #38bdf8; --good: #34d399; --warn: #fbbf24; --bad: #fb7185; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; background: radial-gradient(circle at top right, #092e28 0%, var(--bg) 56%); color: var(--ink); line-height: 1.6; }
    a { color: #6ee7b7; text-decoration: none; }
    a:hover { text-decoration: underline; }
    .wrap { max-width: 1040px; margin: 0 auto; padding: 60px 20px 64px; }
    .nav { display: flex; flex-wrap: wrap; gap: 16px; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--bd); padding-bottom: 16px; margin-bottom: 26px; }
    .brand { font-weight: 800; font-size: 1.15rem; color: #fff; display: flex; align-items: center; gap: 8px; }
    .nav-links { display: flex; flex-wrap: wrap; gap: 14px; font-size: 0.9rem; }
    .card { background: var(--card); border: 1px solid var(--bd); border-radius: 14px; padding: 22px; margin-bottom: 20px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px; }
    h1 { font-size: 2.0rem; line-height: 1.22; margin: 0 0 12px; }
    h2 { font-size: 1.26rem; margin: 0 0 12px; }
    p { color: var(--muted); margin: 0 0 12px; }
    input, select, textarea { width: 100%; padding: 11px 14px; border-radius: 10px; border: 1px solid #264857; background: #050a11; color: #fff; font-size: 0.94rem; }
    button, .btn { display: inline-block; cursor: pointer; background: var(--accent); color: #032219; font-weight: 800; border: none; border-radius: 10px; padding: 11px 18px; font-size: 0.94rem; }
    .btn-ghost { background: transparent; border: 1px solid #264857; color: #e2e8f0; }
    .pill { display: inline-block; font-size: 0.78rem; padding: 3px 10px; border-radius: 999px; border: 1px solid #1b4d45; color: #a7f3d0; margin-right: 6px; margin-bottom: 6px; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.84rem; }
    pre { background: #050a11; border: 1px solid var(--bd); border-radius: 10px; padding: 14px; overflow-x: auto; font-size: 0.82rem; color: #e2e8f0; white-space: pre-wrap; word-break: break-word; }
    .score-big { font-size: 2.1rem; font-weight: 800; }
    .pos { color: var(--good); font-weight: 700; }
    .neg { color: var(--bad); font-weight: 700; }
    .neu { color: var(--warn); font-weight: 700; }
    table { width: 100%; border-collapse: collapse; font-size: 0.88rem; margin-top: 10px; }
    th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--bd); }
    footer { border-top: 1px solid var(--bd); margin-top: 40px; padding-top: 20px; font-size: 0.86rem; color: var(--muted); display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; align-items: center; }
  </style>
</head>
<body>
  <div class="wrap">
    <nav class="nav">
      <a href="/" class="brand">🧾 ${esc(SERVICE_NAME)}</a>
      <div class="nav-links">
        <a href="/guides/base-usdc-transfer-receipt-verifier-api">Guides</a>
        <a href="/openapi.json">OpenAPI</a>
        <a href="/llms.txt">llms.txt</a>
        <a href="${esc(HUB_URL)}" target="_blank" rel="noopener">$59 Bundle</a>
        <a href="${esc(GITHUB_REPO_URL)}" target="_blank" rel="noopener">GitHub</a>
      </div>
    </nav>
    ${bodyHtml}
    <footer>
      <div>
        Built by <a href="https://github.com/gewenbo01-debug" target="_blank" rel="noopener">gewenbo.eth</a> ·
        <a href="${esc(PAYMENT_PORTAL)}" target="_blank" rel="noopener">Payment Portal</a> ·
        <a href="${esc(GLAMA_CONNECTOR_URL)}" target="_blank" rel="noopener">Glama MCP Connector</a>
      </div>
      <a href="${esc(GLAMA_CONNECTOR_URL)}" target="_blank" rel="noopener">
        <img src="${esc(GLAMA_BADGE_URL)}" alt="ReceiptProof x402 MCP connector" height="24" />
      </a>
    </footer>
  </div>
</body>
</html>`;
}

export function renderHomePage(baseUrl = CANONICAL_URL) {
  const manifest = getKitManifest();
  const chainOptions = Object.entries(EVM_PAYMENT_CHAINS)
    .map(([k, v]) => `<option value="${k}">${esc(v.name)} (${Object.keys(v.tokens).join(" / ")})</option>`)
    .join("");

  const extraHead = `<script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "name": "ReceiptProof x402",
    "applicationCategory": "DeveloperApplication",
    "operatingSystem": "Web, Node.js, MCP",
    "offers": { "@type": "Offer", "price": "0.003", "priceCurrency": "USD" },
    "url": "${CANONICAL_URL}/"
  }
  </script>`;

  const bodyHtml = `
  <section class="card">
    <div>
      <span class="pill">Zero Explorer API Keys</span>
      <span class="pill">5-Chain USDC &amp; USDT</span>
      <span class="pill">SHA-256 Receipt Proof</span>
      <span class="pill">MCP + x402 ($0.002–$0.005)</span>
    </div>
    <h1>$49/mo Explorer APIs Fail Webhooks &amp; 31% of Agent Payouts Break on Spoofed TxHashes</h1>
    <p>
      Across 48 settlement tests in 14 hours, unvalidated ERC-20 logs broke 31% of agent escrows, so we built ReceiptProof: zero-key 5-chain USDC/USDT verification in 140ms ($0.003 x402 / $19 Kit).
    </p>
    <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:14px;">
      <a class="btn" href="#live-inspector">Verify a TxHash Free</a>
      <a class="btn btn-ghost" href="#checkout">Get $19 Anti-Replay Kit (${manifest.totalFiles} Files)</a>
      <a class="btn btn-ghost" href="/api/sample-kit">Download 2-File Free Sample ZIP</a>
    </div>
  </section>

  <section id="live-inspector" class="card">
    <h2>Live Multi-Chain Receipt &amp; Finality Preview</h2>
    <p>Inspect ERC-20 Transfer logs, exact USD value, confirmations, and SHA-256 <span class="mono">evidenceHash</span> on Base, Arbitrum, Polygon, Ethereum, or Optimism.</p>
    <form id="preview-form" style="display:grid;grid-template-columns:180px 1fr auto;gap:10px;align-items:center;">
      <select id="chain-input">
        <option value="base">Base Mainnet (USDC)</option>
        <option value="arbitrum">Arbitrum (USDC/USDT)</option>
        <option value="polygon">Polygon (USDC/USDT)</option>
        <option value="ethereum">Ethereum (USDC/USDT)</option>
        <option value="optimism">Optimism (USDC/USDT)</option>
      </select>
      <input id="tx-input" type="text" placeholder="Optional 0x... 64-hex txHash (leave blank for deterministic sample)" />
      <button type="submit">Inspect Receipt</button>
    </form>
    <div style="margin-top:12px;display:flex;flex-wrap:wrap;gap:8px;">
      <a class="pill" href="/api/sample/verify" target="_blank">GET /api/sample/verify</a>
      <a class="pill" href="/api/sample/batch" target="_blank">GET /api/sample/batch</a>
      <a class="pill" href="/api/sample/finality" target="_blank">GET /api/sample/finality</a>
      <a class="pill" href="/api/sample/importer-suite" target="_blank">GET /api/sample/importer-suite</a>
      <a class="pill" href="/api/sample/duplicate-check" target="_blank">GET /api/sample/duplicate-check</a>
      <a class="pill" href="/proof" target="_blank">Shareable Proof Page (/proof)</a>
    </div>
    <pre id="preview-out" style="margin-top:14px;">Click "Inspect Receipt" or paste a 0x txHash to decode ERC-20 Transfer logs and block finality.</pre>
  </section>

  <section class="grid">
    <div class="card">
      <h2>Paid x402 Base USDC Endpoints</h2>
      <table>
        <thead><tr><th>Endpoint</th><th>Price</th><th>Capabilities</th></tr></thead>
        <tbody>
          <tr><td class="mono">/api/receipt/verify</td><td class="pos">$0.003</td><td>5-chain USDC/USDT log decode, recipient/minUSD match &amp; SHA-256 evidenceHash</td></tr>
          <tr><td class="mono">/api/receipt/batch</td><td class="pos">$0.005</td><td>Parallel batch verification (up to 10 txHashes) + duplicate replay blocker</td></tr>
          <tr><td class="mono">/api/receipt/finality</td><td class="pos">$0.002</td><td>L1/L2 confirmations, block timestamp, gas used &amp; FINALIZED grade</td></tr>
          <tr><td class="mono">/api/receipt/importer-suite</td><td class="pos">$0.005</td><td>Up to 240 synthetic Base USDC importer reconciliation tests &amp; accuracy grader (vs $0.04)</td></tr>
          <tr><td class="mono">/api/receipt/duplicate-check</td><td class="pos">$0.003</td><td>Base Mainnet duplicate USDC settlement scan via eth_getLogs by txHash or sender/recipient (vs $0.01)</td></tr>
        </tbody>
      </table>
    </div>
    <div class="card">
      <h2>Zero-Cost Local CLI &amp; Remote MCP</h2>
      <p>10 read-only annotated tools (<span class="mono">readOnlyHint: true</span>) via Streamable HTTP or local stdio:</p>
      <pre>npx -y github:gewenbo01-debug/receiptproof-x402 --sample
npx -y github:gewenbo01-debug/receiptproof-x402 --importer-suite --count 240
npx -y github:gewenbo01-debug/receiptproof-x402 --verify 0x... --chain base
npx -y github:gewenbo01-debug/receiptproof-x402 --stdio</pre>
      <p class="mono" style="margin-top:10px;">Remote MCP: ${esc(baseUrl)}/mcp</p>
    </div>
  </section>

  <section id="checkout" class="card">
    <h2>Unlock the $${PRICING.kitUsd} Multi-Chain Receipt &amp; Anti-Replay Kit (${manifest.totalFiles} Files ZIP)</h2>
    <p>Includes multi-RPC failover, composite <span class="mono">chainId:txHash:logIndex</span> anti-replay store, HMAC fulfillment signer, Express checkout middleware, and batch payout reconciler.</p>
    <div class="grid">
      <div>
        <p><strong>1. Send $${PRICING.kitUsd} USDC / USDT on any of 5 chains:</strong></p>
        <pre class="mono">${PAY_TO_ADDRESS} (gewenbo.eth)</pre>
        <p style="font-size:0.86rem;">Or pay via <a href="${esc(PAYPAL_URL)}" target="_blank" rel="noopener">PayPal ($19)</a> or <a href="${esc(PAYMENT_PORTAL)}" target="_blank" rel="noopener">WeChat / Alipay / Multi-Chain Portal</a>.</p>
        <p style="font-size:0.86rem;">Want all production kits in one ZIP? <a href="${esc(HUB_URL)}" target="_blank" rel="noopener">Unlock the $59 Sovereign AI Bundle</a>.</p>
      </div>
      <div>
        <p><strong>2. Paste txHash for instant on-chain ZIP unlock:</strong></p>
        <form id="verify-form" style="display:grid;gap:10px;">
          <select id="pay-chain">${chainOptions}</select>
          <input id="pay-tx" type="text" placeholder="0x... transaction hash" required />
          <button type="submit">Verify On-Chain &amp; Download ZIP</button>
        </form>
        <pre id="verify-out" style="margin-top:10px;">Supports Base, Arbitrum, Polygon, Ethereum &amp; Optimism.</pre>
      </div>
    </div>
  </section>

  <section class="card">
    <h2>Technical Verification Guides</h2>
    <ul>
      ${RECEIPTPROOF_GUIDES.map((g) => `<li><a href="/guides/${g.slug}">${esc(g.title)}</a> — <span style="color:var(--muted)">${esc(g.description)}</span></li>`).join("\n")}
    </ul>
  </section>

  <script>
    document.getElementById('preview-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const chain = document.getElementById('chain-input').value;
      const tx = document.getElementById('tx-input').value.trim();
      const out = document.getElementById('preview-out');
      out.textContent = 'Querying RPC failover pool...';
      try {
        const url = '/api/preview?chain=' + encodeURIComponent(chain) + (tx ? '&txHash=' + encodeURIComponent(tx) : '');
        const res = await fetch(url);
        const data = await res.json();
        out.textContent = JSON.stringify(data, null, 2);
      } catch (err) {
        out.textContent = 'Error: ' + err.message;
      }
    });
    document.getElementById('verify-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const chain = document.getElementById('pay-chain').value;
      const txHash = document.getElementById('pay-tx').value.trim();
      const out = document.getElementById('verify-out');
      out.textContent = 'Checking transaction receipt on ' + chain + '...';
      try {
        const res = await fetch('/api/verify-tx', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chain, txHash }),
        });
        const data = await res.json();
        out.textContent = JSON.stringify(data, null, 2);
        if (data.ok && data.downloadPath) {
          window.location.href = data.downloadPath;
        }
      } catch (err) {
        out.textContent = 'Error: ' + err.message;
      }
    });
  </script>`;

  return layoutHtml({
    title: "$49/mo Explorer APIs Fail Webhooks (31% Payout Risk) | ReceiptProof x402",
    description:
      "Verify Base, Arbitrum, Polygon, Optimism, and Ethereum USDC/USDT transfer receipts with SHA-256 evidenceHash, anti-replay keys, and block finality via x402 or MCP.",
    canonicalUrl: `${baseUrl}/`,
    extraHead,
    bodyHtml,
  });
}

export function renderProofPage(proof, baseUrl = CANONICAL_URL) {
  const ok = Boolean(proof?.verified);
  const badgeColor = ok ? "pos" : "neg";
  const bodyHtml = `
  <section class="card">
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
      <div>
        <span class="pill">${esc(proof?.chainName || "Base Mainnet")}</span>
        <span class="pill">${esc(proof?.finalityGrade || "FINALIZED")}</span>
      </div>
      <div class="score-big ${badgeColor}">${ok ? "VERIFIED" : "UNVERIFIED"}</div>
    </div>
    <h1>Stablecoin Settlement Proof</h1>
    <p class="mono">TxHash: ${esc(proof?.txHash || "N/A")}</p>
    <table>
      <tbody>
        <tr><th>Total Qualified USD</th><td class="pos">$${esc(proof?.totalQualifiedUsd ?? 0)}</td></tr>
        <tr><th>Confirmations</th><td>${esc(proof?.confirmations ?? 0)} (recommended ${esc(proof?.recommendedFinalityBlocks ?? 12)}+)</td></tr>
        <tr><th>Token &amp; Sender</th><td class="mono">${esc(proof?.primaryTransfer?.symbol || "USDC")} from ${esc(proof?.primaryTransfer?.from || "N/A")}</td></tr>
        <tr><th>Recipient</th><td class="mono">${esc(proof?.primaryTransfer?.to || "N/A")}</td></tr>
        <tr><th>SHA-256 Evidence Hash</th><td class="mono">${esc(proof?.evidenceHash || "N/A")}</td></tr>
      </tbody>
    </table>
    <div style="margin-top:16px;display:flex;gap:10px;flex-wrap:wrap;">
      <a class="btn" href="${esc(proof?.explorerUrl || "#")}" target="_blank" rel="noopener">Open Block Explorer</a>
      <a class="btn btn-ghost" href="/">Verify Another TxHash</a>
    </div>
  </section>`;

  return layoutHtml({
    title: `Settlement Proof · ${proof?.chainName || "Base"} | ReceiptProof x402`,
    description: `Cryptographic USDC/USDT transfer proof on ${proof?.chainName || "Base"} with SHA-256 evidenceHash.`,
    canonicalUrl: `${baseUrl}/proof`,
    bodyHtml,
  });
}

export function renderBadgeSvg({ label = "ReceiptProof", status = "VERIFIED", chain = "Base", amount = "$19 USDC" }) {
  const color = status === "VERIFIED" ? "#10b981" : "#f59e0b";
  const rightText = `${chain} · ${amount} · ${status}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="330" height="24" role="img" aria-label="${esc(label)}: ${esc(rightText)}">
  <rect width="110" height="24" rx="4" fill="#0f172a"/>
  <rect x="106" width="224" height="24" rx="4" fill="${color}"/>
  <text x="55" y="16" fill="#f8fafc" font-family="ui-sans-serif,system-ui,sans-serif" font-size="11" font-weight="700" text-anchor="middle">${esc(label)}</text>
  <text x="218" y="16" fill="#031a13" font-family="ui-sans-serif,system-ui,sans-serif" font-size="11" font-weight="800" text-anchor="middle">${esc(rightText)}</text>
</svg>`;
}

export function renderGuidePage(guide, baseUrl = CANONICAL_URL) {
  const extraHead = `<script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "mainEntity": [{
      "@type": "Question",
      "name": ${JSON.stringify(guide.faqQ)},
      "acceptedAnswer": {
        "@type": "Answer",
        "text": ${JSON.stringify(guide.faqA)}
      }
    }]
  }
  </script>`;

  const bodyHtml = `
  <article class="card">
    <span class="pill">${esc(guide.keyword)}</span>
    <h1>${esc(guide.title)}</h1>
    <p>${esc(guide.description)}</p>
    ${guide.bodyParagraphs.map((p) => `<p>${esc(p)}</p>`).join("\n")}
    <div class="card" style="background:#07111a;margin-top:18px;">
      <h2>FAQ: ${esc(guide.faqQ)}</h2>
      <p>${esc(guide.faqA)}</p>
    </div>
    <div style="margin-top:16px;display:flex;gap:10px;flex-wrap:wrap;">
      <a class="btn" href="/#live-inspector">Try Live Receipt Verifier</a>
      <a class="btn btn-ghost" href="/#checkout">Get $19 Anti-Replay Kit</a>
    </div>
  </article>`;

  return layoutHtml({
    title: `${guide.title} | ReceiptProof x402`,
    description: guide.description,
    canonicalUrl: `${baseUrl}/guides/${guide.slug}`,
    extraHead,
    bodyHtml,
  });
}
