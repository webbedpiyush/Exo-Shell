/**
 * Agent Configuration
 */

import { config } from 'dotenv';
import { ARC_TESTNET } from '@exoshell/shared';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

// ESM equivalent of __dirname
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load .env from project root (2 levels up from packages/agent/src)
config({ path: resolve(__dirname, '../../../.env') });

export const agentConfig = {
    // Arc Network
    arc: {
        rpcUrl: process.env.ARC_RPC_URL || ARC_TESTNET.rpcUrl,
        chainId: parseInt(process.env.ARC_CHAIN_ID || String(ARC_TESTNET.chainId), 10),
        explorerUrl: process.env.ARC_EXPLORER_URL || ARC_TESTNET.explorerUrl,
        pollingIntervalMs: parseInt(process.env.ARC_POLLING_INTERVAL_MS || '500', 10),
        finalityTimeoutMs: parseInt(process.env.ARC_FINALITY_TIMEOUT_MS || '5000', 10),
    },

    // Circle Wallet
    circle: {
        apiKey: process.env.CIRCLE_API_KEY || '',
        entitySecret: process.env.CIRCLE_ENTITY_SECRET || '',
        walletId: process.env.AGENT_WALLET_ID || '',
    },

    // Gemini
    gemini: {
        apiKey: process.env.GOOGLE_AI_API_KEY || '',
        model: 'gemini-2.0-flash',
    },

    // Provider endpoint
    provider: {
        url: process.env.PROVIDER_URL || 'http://localhost:3001',
    },

    // Budget limits
    budget: {
        maxPerJobUsdc: parseFloat(process.env.MAX_JOB_BUDGET_USDC || '1.0'),
        maxDailyUsdc: parseFloat(process.env.MAX_DAILY_BUDGET_USDC || '10.0'),
    },
} as const;
