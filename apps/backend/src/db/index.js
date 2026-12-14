import pg from 'pg';
import {readFileSync} from 'node:fs';

const { Pool } = pg;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  host: process.env.POSTGRES_HOST,
  port: Number(process.env.POSTGRES_PORT || 5432),
  database: process.env.POSTGRES_DB,
  user: process.env.POSTGRES_USER,
  password: readFileSync('/run/secrets/db-password', 'utf8').trim(),
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000
});

pool.on('error', (error) => {
  console.error(JSON.stringify({ event: 'postgres_client_error', type: error.name }));
});

export default pool;
