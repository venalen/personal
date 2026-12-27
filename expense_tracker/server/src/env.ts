import dotenv from 'dotenv';
import path from 'path';

// Must be the first import in index.ts: other modules read process.env as they load.
dotenv.config({ path: path.resolve(__dirname, '..', '..', '.env') });
