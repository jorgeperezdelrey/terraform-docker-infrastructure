import { readFile } from 'node:fs/promises';
import express from 'express';
import pool from './db/index.js';
import cache, { connectCache } from './services/cache.js';

const app = express();
const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535');
}

const statusOptions = ['pending', 'in_progress', 'done'];
const priorityOptions = ['low', 'medium', 'high'];
const categories = ['General', 'Docker', 'CI/CD', 'API', 'Datos', 'Frontend', 'Redes', 'Seguridad'];
const cacheTtlSeconds = 60;
const joinTasks = `
  SELECT t.id, t.title, t.status, t.priority, t.category, t.created_at, t.updated_at,
         t.updated_at::text AS version, u.id AS user_id, u.username
  FROM tasks t JOIN users u ON u.id = t.user_id ORDER BY t.id ASC`;

app.disable('x-powered-by');
app.use(express.json({limit: '12kb'}));
app.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

const route = handler => (req, res, next) => handler(req, res).catch(next);

app.get('/health', (_req, res) => res.json({status: 'ok'}));

app.get('/api/health', route(async (_req, res) => {
  const [database, redis] = await Promise.allSettled([
    pool.query('SELECT 1'), cache.ping()
  ]);
  res.json({
    api: true,
    postgres: database.status === 'fulfilled',
    redis: redis.status === 'fulfilled' && redis.value === 'PONG'
  });
}));

app.get('/api/users', route(async (_req, res) => {
  const { rows } = await pool.query('SELECT id, username FROM users ORDER BY username');
  res.json({data: rows, categories});
}));

app.get('/api/tasks', route(async (_req, res) => {
  // A concurrent reader may fill an old key, but it can never refill the current one.
  const version = await pool.query('SELECT revision FROM board_version WHERE singleton');
  const key = `board:v2:${version.rows[0].revision}`;
  const cached = await cache.get(key).catch(() => null);
  if (cached) return res.json({source: 'redis', data: JSON.parse(cached)});

  const { rows } = await pool.query(joinTasks);
  await cache.setEx(key, cacheTtlSeconds, JSON.stringify(rows)).catch(() => {});
  res.json({source: 'postgres', data: rows});
}));

function taskValues({title, user_id, status, category, priority}) {
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 255 ||
      !Number.isInteger(user_id) || user_id < 1 || user_id > 2147483647 ||
      !statusOptions.includes(status) || !categories.includes(category) ||
      !priorityOptions.includes(priority)) {
    return null;
  }
  return [title.trim(), user_id, status, category, priority];
}

app.post('/api/tasks', route(async (req, res) => {
  const values = taskValues(req.body ?? {});
  const requestId = req.get('Idempotency-Key') || null;
  if (!values || (requestId && !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestId))) {
    return res.status(400).json({error: 'Revisa los datos de la tarea.'});
  }
  const created = await pool.query(`
    INSERT INTO tasks (title, user_id, status, category, priority, request_id)
    VALUES ($1, $2, $3, $4, $5, $6)
    ON CONFLICT (request_id) DO NOTHING RETURNING id`, [...values, requestId]);
  if (created.rowCount) return res.status(201).json(created.rows[0]);
  const existing = await pool.query('SELECT id FROM tasks WHERE request_id = $1', [requestId]);
  if (!existing.rowCount) return res.status(409).json({error: 'La tarea ya no existe.'});
  res.json(existing.rows[0]);
}));

app.param('id', (req, res, next, id) => {
  if (!/^[1-9]\d{0,9}$/.test(id) || Number(id) > 2147483647) {
    return res.status(400).json({error: 'Identificador incorrecto.'});
  }
  next();
});

function mutationResponse(res, result) {
  if (result.rowCount) return res.json(result.rows[0]);
  res.status(409).json({error: 'Esta tarea ha cambiado o se ha eliminado. Actualiza el tablero.'});
}

app.put('/api/tasks/:id', route(async (req, res) => {
  const values = taskValues(req.body ?? {});
  if (!values || typeof req.body.version !== 'string') {
    return res.status(400).json({error: 'Revisa los datos de la tarea.'});
  }
  const result = await pool.query(`
    UPDATE tasks SET title = $1, user_id = $2, status = $3, category = $4,
      priority = $5, updated_at = clock_timestamp()
    WHERE id = $6 AND updated_at::text = $7 RETURNING id`,
    [...values, req.params.id, req.body.version]);
  mutationResponse(res, result);
}));

app.delete('/api/tasks/:id', route(async (req, res) => {
  if (typeof req.body?.version !== 'string') {
    return res.status(400).json({error: 'Falta la versión de la tarea.'});
  }
  const result = await pool.query(
    'DELETE FROM tasks WHERE id = $1 AND updated_at::text = $2 RETURNING id',
    [req.params.id, req.body.version]);
  mutationResponse(res, result);
}));

app.use((err, _req, res, _next) => {
  if (err.code === '23503' || err.status === 400 || err.status === 413) {
    return res.status(400).json({error: 'Revisa los datos y la persona asignada.'});
  }
  console.error(JSON.stringify({event: 'request_failed', type: err.name}));
  res.status(503).json({error: 'Servicio temporalmente no disponible.'});
});

try {
  const migration = await readFile(new URL('./board.sql', import.meta.url), 'utf8');
  await pool.query(migration);
  connectCache().catch(error => console.error('Redis:', error.name));
  app.listen(port, '0.0.0.0', () => console.log('Task API ready'));
} catch (error) {
  console.error('Startup failed:', error.message);
  process.exit(1);
}
