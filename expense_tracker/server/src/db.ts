import { Pool } from 'pg';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ...(process.env.NODE_ENV === 'production' ? { ssl: { rejectUnauthorized: false } } : {}),
});

// Without a listener, a dropped idle connection crashes the process. The pool replaces it.
pool.on('error', (err) => {
  console.error('Idle database connection failed:', err);
});

export default pool;
