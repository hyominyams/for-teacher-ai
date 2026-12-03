import assert from 'node:assert/strict';
import http from 'node:http';
import { once, EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import { test } from 'node:test';
import { waitForNextStartup } from './startup.mjs';

test('startup waits until the page, including its route, responds successfully', async t => {
  let requests = 0;
  const server = http.createServer((_req, res) => {
    res.statusCode = ++requests === 1 ? 404 : requests === 2 ? 503 : 200;
    res.end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.closeAllConnections());
  t.after(() => server.close());
  const child = new EventEmitter();
  await waitForNextStartup(child, `http://127.0.0.1:${server.address().port}/login`, { timeoutMs: 1500, retryMs: 10 });
  assert.equal(requests, 3);
  assert.equal(child.listenerCount('exit'), 0);
});

test('child failure interrupts readiness checks instead of waiting for the deadline', async t => {
  const child = spawn(process.execPath, ['-e', 'process.exit(7)'], { stdio: 'ignore' });
  t.after(() => child.kill());
  await assert.rejects(waitForNextStartup(child, 'http://127.0.0.1:1/login', { timeoutMs: 2500 }), /코드 7/);
  assert.equal(child.listenerCount('error'), 0);
});

test('a connection that never responds cannot hold the startup probe open', async t => {
  const server = http.createServer(() => {});
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.closeAllConnections());
  t.after(() => server.close());
  await assert.rejects(waitForNextStartup(new EventEmitter(), `http://127.0.0.1:${server.address().port}/login`,
    { timeoutMs: 100, retryMs: 10 }), /제한 시간/);
});
