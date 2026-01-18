/**
 * ExoShell Shared Types
 * Common interfaces for the decentralized compute grid
 */

// ══════════════════════════════════════════════════════════════
// Arc Network Constants
// ══════════════════════════════════════════════════════════════

export const ARC_TESTNET = {
    chainId: 5042002,
    chainIdHex: '0x4CF5F2',
    rpcUrl: 'https://rpc.testnet.arc.network',
    wsUrl: 'wss://rpc.testnet.arc.network',
    explorerUrl: 'https://testnet.arcscan.app',
    faucetUrl: 'https://faucet.circle.com',
    currencySymbol: 'USDC',
    networkName: 'Arc Testnet',
} as const;

// USDC on Arc Testnet (placeholder - get actual address from faucet)
export const USDC_ADDRESS = '0x0000000000000000000000000000000000000001';

// ══════════════════════════════════════════════════════════════
// x402 Protocol Types
// ══════════════════════════════════════════════════════════════

export interface PaymentRequirement {
    /** Chain ID in CAIP-2 format (e.g., "eip155:5042002") */
    network: string;
    /** Token address (USDC) */
    token: string;
    /** Recipient wallet address */
    recipient: string;
    /** Amount in smallest unit (6 decimals for USDC) */
    amount: string;
    /** Unique nonce to prevent replay attacks */
    nonce: string;
    /** Unix timestamp when this requirement expires */
    expiresAt: number;
}

export interface PaymentSignature {
    /** Transaction hash on Arc */
    txHash: string;
    /** The nonce from PaymentRequirement */
    nonce: string;
    /** Timestamp of signature */
    timestamp: number;
}

export interface SignedReceipt {
    /** Unique job identifier */
    jobId: string;
    /** Payment transaction hash */
    paymentTxHash: string;
    /** SHA256 hash of the execution result */
    resultHash: string;
    /** Unix timestamp */
    timestamp: number;
    /** EIP-712 signature from provider */
    providerSignature: string;
}

// ══════════════════════════════════════════════════════════════
// Execution Types
// ══════════════════════════════════════════════════════════════

export type SupportedLanguage = 'python' | 'javascript' | 'bash';

export interface ExecutionRequest {
    /** Code to execute */
    code: string;
    /** Programming language */
    language: SupportedLanguage;
    /** Optional stdin input */
    stdin?: string;
    /** Environment variables (sanitized) */
    env?: Record<string, string>;
    /** Max execution time in ms (default: 30000) */
    timeout?: number;
}

export interface ExecutionResult {
    /** Whether execution succeeded */
    success: boolean;
    /** Standard output */
    stdout: string;
    /** Standard error */
    stderr: string;
    /** Exit code */
    exitCode: number;
    /** Execution time in ms */
    executionTimeMs: number;
    /** Signed receipt for dispute resolution */
    receipt: SignedReceipt;
}

// ══════════════════════════════════════════════════════════════
// Security Types
// ══════════════════════════════════════════════════════════════

export interface SecurityAudit {
    /** Whether code passed security check */
    safe: boolean;
    /** Reasoning from Gemini */
    reasoning: string;
    /** Risk score 0-100 */
    riskScore: number;
    /** Detected threat categories */
    threats: string[];
}

export interface ProviderInfo {
    /** Provider wallet address */
    address: string;
    /** Amount staked in USDC */
    stakedAmount: string;
    /** Reputation score 0-100 */
    reputation: number;
    /** Total jobs completed */
    jobsCompleted: number;
    /** Price per execution in USDC */
    priceUsdc: string;
    /** Current wallet balance in USDC */
    balance: string;
    /** Supported languages */
    languages: SupportedLanguage[];
}

// ══════════════════════════════════════════════════════════════
// API Response Types
// ══════════════════════════════════════════════════════════════

export interface ApiError {
    error: string;
    code: string;
    details?: unknown;
}

export interface HealthResponse {
    status: 'ok' | 'degraded' | 'down';
    version: string;
    uptime: number;
    provider: ProviderInfo;
    /** Whether execution is currently enabled on provider */
    executionEnabled?: boolean;
    /** Circuit breaker status (from agent policy layer) */
    circuitBreaker?: {
        active: boolean;
        reason?: string;
        triggeredAt?: number;
    };
    /** Policy state from agent layer */
    policyState?: {
        day: string;
        dailySpendUsdc: number;
        lastRecipient?: string;
        violationCount: number;
        lastViolation?: {
            reason: string;
            recipient?: string;
            amountUsdc?: string;
            timestamp: number;
        };
        updatedAt: number;
    };
}
