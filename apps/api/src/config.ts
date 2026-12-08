import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');

export const config = {
  port: Number(process.env.PORT || process.env.SERVER_PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  jwtSecret: process.env.JWT_SECRET || 'rabbittree-dev-secret-change-in-production',
  publicUrl: (process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || process.env.SERVER_PORT || 3000}`).replace(/\/$/, ''),
  databasePath: process.env.DATABASE_PATH
    ? path.resolve(process.env.DATABASE_PATH)
    : path.join(repoRoot, 'data', 'rabbittree.db'),
  uploadsDir: process.env.UPLOADS_DIR
    ? path.resolve(process.env.UPLOADS_DIR)
    : path.join(repoRoot, 'data', 'uploads'),
  webDistDir: path.join(repoRoot, 'apps', 'web', 'dist'),
  nativeAssociationDir: process.env.NATIVE_ASSOCIATION_DIR
    ? path.resolve(process.env.NATIVE_ASSOCIATION_DIR, '.well-known')
    : undefined,
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:4173,capacitor://localhost,http://localhost')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
};
