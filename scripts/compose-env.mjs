// Creates .env with random secrets for docker compose. Never overwrites an existing one.
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';

if (existsSync('.env')) console.log('.env already exists, nothing changed');
else {
  const secret = () => randomBytes(32).toString('hex');
  writeFileSync('.env', `POSTGRES_PASSWORD=${secret()}\nJWT_SECRET=${secret()}\n`, { mode: 0o600 });
  console.log('Created .env');
}
