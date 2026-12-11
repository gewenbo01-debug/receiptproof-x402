import http from "node:http";
import { routeRequest } from "./src/router.js";

const PORT = Number(process.env.PORT || 3000);

const server = http.createServer((req, res) => {
  routeRequest(req, res).catch((err) => {
    res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: err.message }));
  });
});

server.listen(PORT, () => {
  console.log(`ReceiptProof x402 listening on http://127.0.0.1:${PORT}`);
});
