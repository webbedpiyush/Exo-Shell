/**
 * Session Key CLI (demo)
 * Generates a local session key with limits.
 */

import { createSessionKey } from './policy/sessionKeys.js';

const state = createSessionKey();
console.log('Session key created:');
console.log(`TOKEN=${state.token}`);
console.log(`EXPIRES_AT=${new Date(state.expiresAt).toISOString()}`);
console.log(`MAX_SPEND_USDC=${state.maxSpendUsdc}`);
console.log(`MAX_TX=${state.maxTx}`);
