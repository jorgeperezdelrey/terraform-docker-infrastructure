import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';

const base = 'http://127.0.0.1:18088';
async function request(path, method = 'GET', body, expected = 200, headers = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {'Content-Type': 'application/json', ...headers},
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000)
  });
  assert.equal(res.status, expected, method + ' ' + path);
  return res.json();
}

test('the proxy, frontend and dependencies respond', async () => {
  assert.equal((await (await fetch(base + '/healthz')).text()).trim(), 'ok');
  assert.match(await (await fetch(base)).text(), /id="root"/);
  assert.deepEqual(await request('/api/health'), {api: true, redis: true, postgres: true});
});

test('rejects invalid data before writing', async () => {
  await request('/api/tasks', 'POST', {title: '   '}, 400);
  await request('/api/tasks/invalid', 'PUT', {}, 400);
  await request('/api/tasks/1', 'DELETE', {}, 400);
});

test('create, retry, read from Redis, change state and delete through Nginx', async t => {
  const users = (await request('/api/users')).data;
  const draft = {title: 'Testing ' + randomUUID(), status: 'pending', user_id: users[0].id,
    category: 'General', priority: 'medium'};
  const key = {'Idempotency-Key': randomUUID()};
  const created = await request('/api/tasks', 'POST', draft, 201, key);
  const path = '/api/tasks/' + created.id;
  const find = async () => (await request('/api/tasks')).data.find(item => item.id === created.id);
  t.after(async () => {
    const leftover = await find();
    if (leftover) await request(path, 'DELETE', {version: leftover.version});
  });
  assert.deepEqual(await request('/api/tasks', 'POST', draft, 200, key), created);
  const first = await find();
  assert.equal(first.title, draft.title);
  assert.equal('email' in first, false);
  assert.equal((await request('/api/tasks')).source, 'redis');
  const changed = {...first, title: 'Updated', status: 'done', priority: 'high',
    user_id: users.at(-1).id, category: 'Docker'};
  await request(path, 'PUT', changed);
  const current = await find();
  for (const field of ['title', 'status', 'priority', 'category', 'user_id']) {
    assert.equal(current[field], changed[field]);
  }
  await request(path, 'PUT', first, 409);
  await request(path, 'DELETE', {version: first.version}, 409);
  await request(path, 'DELETE', {version: current.version});
  assert.equal(await find(), undefined);
});
