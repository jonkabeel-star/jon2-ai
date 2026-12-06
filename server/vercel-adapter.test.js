"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { handleRequest } = require("./server");

function makeRequest({ method = "GET", url = "/api/health", headers = {} } = {}) {
  const request = new EventEmitter();
  request.method = method;
  request.url = url;
  request.headers = { host: "jon2.test", ...headers };
  request.socket = { encrypted: false, remoteAddress: "127.0.0.1" };
  return request;
}

function makeResponse() {
  return {
    statusCode: 0,
    headers: {},
    body: "",
    headersSent: false,
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    writeHead(status, headers = {}) {
      this.statusCode = status;
      Object.entries(headers).forEach(([name, value]) => this.setHeader(name, value));
      this.headersSent = true;
    },
    end(value = "") {
      this.body += value;
      this.headersSent = true;
    }
  };
}

test("exported request handler answers health without starting a listener", async () => {
  const request = makeRequest();
  const response = makeResponse();

  await handleRequest(request, response);

  assert.equal(response.statusCode, 200);
  const payload = JSON.parse(response.body);
  assert.equal(payload.project, "Jon2 AI");
  assert.equal(payload.publicLaunchReady, false);
  assert.equal(payload.chatEnabled, false);
  assert.equal(response.headers["cache-control"], "no-store");
});

test("exported request handler answers same-origin CORS preflight", async () => {
  const request = makeRequest({
    method: "OPTIONS",
    url: "/api/video/projects",
    headers: { origin: "http://jon2.test" }
  });
  const response = makeResponse();

  await handleRequest(request, response);

  assert.equal(response.statusCode, 204);
  assert.equal(response.body, "");
});

test("exported request handler rejects an unlisted cross-origin request", async () => {
  const request = makeRequest({
    method: "GET",
    url: "/api/health",
    headers: { origin: "https://untrusted.example" }
  });
  const response = makeResponse();

  await handleRequest(request, response);

  assert.equal(response.statusCode, 403);
  assert.equal(JSON.parse(response.body).error, "هذا المصدر غير مسموح له بالاتصال.");
});

test("Vercel catch-all exports the streaming body-parser configuration", () => {
  const vercelHandler = require("../api/[...path].js");
  assert.equal(typeof vercelHandler, "function");
  assert.deepEqual(vercelHandler.config, { api: { bodyParser: false } });
});

test("Vercel catch-all forwards requests to the shared API handler", async () => {
  const vercelHandler = require("../api/[...path].js");
  const request = makeRequest();
  const response = makeResponse();

  await vercelHandler(request, response);

  assert.equal(response.statusCode, 200);
  assert.equal(JSON.parse(response.body).project, "Jon2 AI");
});

test("nested auth and video Vercel routes export the shared handler", () => {
  const routes = [
    ["../api/auth/me.js", "me"],
    ["../api/auth/login.js", "login"],
    ["../api/auth/register.js", "register"],
    ["../api/auth/logout.js", "logout"],
    ["../api/video/projects.js", "projects"],
    ["../api/video/projects/[id].js", "project id"],
    ["../api/video/projects/[id]/[action].js", "project action"]
  ];

  for (const [modulePath, label] of routes) {
    const route = require(modulePath);
    assert.equal(typeof route, "function", label);
    assert.deepEqual(route.config, { api: { bodyParser: false } }, label);
  }
});
