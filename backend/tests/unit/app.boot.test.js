// Checks that the whole app loads and that the security gate works before any database call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../../src/app.js';

const app = createApp();

test('health check responds', async () => {
  const res = await request(app).get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
});

test('protected routes refuse requests without a token', async () => {
  for (const path of ['/api/student/exams', '/api/examiner/exams', '/api/admin/users']) {
    const res = await request(app).get(path);
    assert.equal(res.status, 401, path);
    assert.match(res.body.error, /sign in/i);
  }
});

test('an unknown route returns a JSON 404', async () => {
  const res = await request(app).get('/api/nope');
  assert.equal(res.status, 404);
  assert.deepEqual(res.body, { error: 'Not found' });
});

test('a garbled token is rejected', async () => {
  const res = await request(app).get('/api/student/exams').set('Authorization', 'Bearer not-a-token');
  assert.equal(res.status, 401);
});
