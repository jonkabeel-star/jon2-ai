import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../flow-studio.html', import.meta.url), 'utf8');

test('Flow Studio exposes the required safe MVP node types', () => {
  for (const type of ['trigger', 'text', 'condition', 'transform', 'output']) {
    assert.match(html, new RegExp('data-type="' + type + '"'));
  }
});

test('Flow Studio supports local save, JSON import/export, and execution', () => {
  for (const token of ['localStorage.setItem', 'jon2-workflow.json', 'JSON.parse', 'function run()', "status:'completed'"]) {
    assert.ok(html.includes(token), 'Missing expected capability: ' + token);
  }
});

test('Flow Studio rejects invalid graph references and stops cycles', () => {
  assert.ok(html.includes('صيغة التدفق غير صالحة'));
  assert.ok(html.includes('اكتُشفت حلقة'));
});

test('Flow Studio does not evaluate user-provided code', () => {
  assert.doesNotMatch(html, /\beval\s*\(|new Function\s*\(|\bexec\s*\(/);
});

test('Flow Studio cloud controls use authenticated API requests without persisting the API key', () => {
  for (const token of ['connectCloud', 'saveCloud', 'refreshCloud', 'loadCloud', 'runCloud', 'historyCloud', "Authorization':'Bearer '", '/api/flows/']) {
    assert.ok(html.includes(token), 'Missing cloud integration: ' + token);
  }
  assert.ok(html.includes("let flow=") && html.includes("cloudKey=''"));
  assert.ok(html.includes("type=\"password\""));
  assert.ok(!html.includes("localStorage.setItem('cloudKey'") && !html.includes('localStorage.setItem("jon2_api_key"'));
});
