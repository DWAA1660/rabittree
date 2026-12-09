import { createServer } from 'node:http';
import { createApp } from '../../apps/api/dist/app.js';
import { config } from '../../apps/api/dist/config.js';
import { createDatabase } from '../../apps/api/dist/db.js';

if (process.env.NODE_ENV !== 'test' || !process.env.DATABASE_PATH || !process.env.UPLOADS_DIR) {
  throw new Error('The Playwright server requires a test-only database and uploads directory.');
}

// Playwright owns and tears down this loopback process. Do not expire idle sockets
// between fixture steps: a busy HTTP worker can otherwise reuse a socket right when
// Node's five-second default closes it. Request and browser assertion timeouts stay intact.
const app = createApp(createDatabase(config.databasePath));
createServer({ keepAliveTimeout: 0 }, app).listen(config.port, '127.0.0.1');
