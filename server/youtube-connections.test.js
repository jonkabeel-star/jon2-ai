"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { clearOAuthCookie } = require("./youtube-connections");

test("clears the __Host OAuth cookie using the original root path", () => {
  const response = { headers: {}, setHeader(name, value) { this.headers[name] = value; } };
  clearOAuthCookie(response);
  const cookie = response.headers["Set-Cookie"];
  assert.match(cookie, /^__Host-jon2_youtube_oauth=;/);
  assert.match(cookie, /Path=\//);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /Max-Age=0/);
  assert.doesNotMatch(cookie, /Path=\/api\//);
});
