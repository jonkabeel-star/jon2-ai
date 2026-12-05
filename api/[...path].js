"use strict";

const { handleRequest } = require("../server/server");

module.exports = async function jon2Api(request, response) {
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
};

// The API applies its own bounded streaming body reader and rejects oversized
// requests before parsing. Disable Vercel's eager body parser so the stream
// remains available to server/server.js.
module.exports.config = {
  api: {
    bodyParser: false
  }
};
