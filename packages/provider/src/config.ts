/**
 * ExoShell Provider Configuration
 * Centralized config loading from environment
 */

import { config } from 'dotenv';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { ARC_TESTNET } from '@exoshell/shared';

// ESM equivalent of __dirname
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load .env from project root (2 levels up from packages/provider/src)
config({ path: resolve(__dirname, '../../../.env') });

// ══════════════════════════════════════════════════════════════
// Environment Helpers
// ══════════════════════════════════════════════════════════════

function optionalEnv(key: string, defaultValue: string): string {
    return process.env[key] || defaultValue;
}

// ══════════════════════════════════════════════════════════════
// Configuration Object
// ══════════════════════════════════════════════════════════════

export const config$ = {
    // Server
    port: parseInt(optionalEnv('PROVIDER_PORT', '3001'), 10),
    host: optionalEnv('PROVIDER_HOST', '0.0.0.0'),

    // Arc Network
    arc: {
        rpcUrl: optionalEnv('ARC_RPC_URL', ARC_TESTNET.rpcUrl),
        chainId: parseInt(optionalEnv('ARC_CHAIN_ID', String(ARC_TESTNET.chainId)), 10),
        explorerUrl: optionalEnv('ARC_EXPLORER_URL', ARC_TESTNET.explorerUrl),
    },

    // Circle Wallet
    circle: {
        apiKey: process.env.CIRCLE_API_KEY || '',
        entitySecret: process.env.CIRCLE_ENTITY_SECRET || '',
        walletId: process.env.PROVIDER_WALLET_ID || process.env.PROVIDER_ADDRESS || '',
    },

    // Gemini AI
    gemini: {
        apiKey: process.env.GOOGLE_AI_API_KEY || '',
        model: 'gemini-2.0-flash',
    },

    // Execution
    execution: {
        priceUsdc: optionalEnv('EXECUTION_PRICE_USDC', '0.01'),
        maxTimeMs: parseInt(optionalEnv('MAX_EXECUTION_TIME_MS', '30000'), 10),
        stakeAmountUsdc: optionalEnv('STAKE_AMOUNT_USDC', '100'),
    },

    // Docker Security Limits
    docker: {
        /** Maximum number of processes (fork bomb protection) */
        pidsLimit: 100,
        /** File descriptor limits */
        nofileSoft: 1024,
        nofileHard: 2048,
        /** Process limits */
        nprocSoft: 50,
        nprocHard: 100,
        /** Memory limit in bytes (128MB) */
        memoryBytes: 128 * 1024 * 1024,
        /** CPU quota (50% of one core) */
        cpuQuota: 50000,
        cpuPeriod: 100000,
        /** Tmpfs size for /tmp */
        tmpfsSizeMb: 64,
    },
} as const;

// ══════════════════════════════════════════════════════════════
// Docker Image Mapping
// ══════════════════════════════════════════════════════════════

export const LANGUAGE_IMAGES: Record<string, string> = {
    python: 'python:3.11-alpine',
    javascript: 'node:20-alpine',
    bash: 'alpine:3.19',
};

export const LANGUAGE_COMMANDS: Record<string, (code: string) => string[]> = {
    python: (code) => ['python', '-c', code],
    javascript: (code) => ['node', '-e', code],
    bash: (code) => ['sh', '-c', code],
};
