"use strict";

const { handleRequest } = require("./server");

async function vercelHandler(request, response) {
  try {
    await handleRequest(request, response);
  } catch {
    if (response.headersSent) {
      response.end();
      return;
    }
    response.writeHead(500, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    });
    response.end(JSON.stringify({ error: "حدث خطأ داخلي في خدمة Jon2." }));
  }
}

module.exports = vercelHandler;
