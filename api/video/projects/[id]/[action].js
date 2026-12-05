"use strict";

const handler = require("../../../../server/vercel-handler");

module.exports = handler;
module.exports.config = { api: { bodyParser: false } };
