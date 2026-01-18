/**
 * x402 Payment Middleware
 * Implements the HTTP 402 Payment Required handshake
 */

import type { Response, NextFunction } from 'express';
import { ethers } from 'ethers';
import { v4 as uuidv4 } from 'uuid';
import type { PaymentRequirement, PaymentSignature } from '@exoshell/shared';
import { USDC_ADDRESS } from '@exoshell/shared';
import { config$ } from '../config.js';
import type { AuditedRequest } from './semanticFirewall.js';

// ══════════════════════════════════════════════════════════════
// Replay Attack Prevention
// ══════════════════════════════════════════════════════════════

const usedNonces = new Map<string, number>();
const usedTxHashes = new Set<string>();

// Clean up old nonces every hour
setInterval(() => {
    usedNonces.clear();
    usedTxHashes.clear();
}, 60 * 60 * 1000);

// ══════════════════════════════════════════════════════════════
// Arc RPC Provider
// ══════════════════════════════════════════════════════════════

let arcProvider: ethers.JsonRpcProvider | null = null;

function getArcProvider(): ethers.JsonRpcProvider {
    if (!arcProvider) {
        arcProvider = new ethers.JsonRpcProvider(config$.arc.rpcUrl, {
            chainId: config$.arc.chainId,
            name: 'arc-testnet',
        });
    }
    return arcProvider;
}

// ══════════════════════════════════════════════════════════════
// Payment Requirement Header Encoding
// ══════════════════════════════════════════════════════════════

function encodePaymentRequirement(req: PaymentRequirement): string {
    return Buffer.from(JSON.stringify(req)).toString('base64');
}

function decodePaymentSignature(header: string): PaymentSignature | null {
    try {
        // Format: "x402 <base64-encoded-json>"
        const token = header.replace('x402 ', '');
        const decoded = Buffer.from(token, 'base64').toString('utf-8');
        return JSON.parse(decoded);
    } catch {
        return null;
    }
}

// ══════════════════════════════════════════════════════════════
// Payment Verification
// ══════════════════════════════════════════════════════════════

async function verifyPaymentOnArc(
    txHash: string,
    expectedRecipient: string,
    expectedAmountWei: bigint
): Promise<{ valid: boolean; reason?: string }> {
    try {
        const provider = getArcProvider();

        // Get transaction receipt for confirmation status
        const receipt = await provider.getTransactionReceipt(txHash);
        if (!receipt) {
            return { valid: false, reason: 'Transaction not found or not confirmed' };
        }

        if (receipt.status !== 1) {
            return { valid: false, reason: 'Transaction failed' };
        }

        // Get transaction details
        const tx = await provider.getTransaction(txHash);
        if (!tx) {
            return { valid: false, reason: 'Transaction details not found' };
        }

        // For native USDC transfers on Arc, check the 'to' and 'value' fields
        // Note: If USDC is an ERC20, this would need to parse logs instead
        if (tx.to?.toLowerCase() !== expectedRecipient.toLowerCase()) {
            return { valid: false, reason: 'Recipient mismatch' };
        }

        if (tx.value < expectedAmountWei) {
            return {
                valid: false,
                reason: `Insufficient amount: expected ${expectedAmountWei}, got ${tx.value}`,
            };
        }

        return { valid: true };
    } catch (error) {
        console.error('[x402] Verification error:', error);
        return { valid: false, reason: 'Verification failed' };
    }
}

// ══════════════════════════════════════════════════════════════
// Middleware Implementation
// ══════════════════════════════════════════════════════════════

export interface PaymentVerifiedRequest extends AuditedRequest {
    paymentTxHash?: string;
    paymentNonce?: string;
}

export async function x402Middleware(
    req: PaymentVerifiedRequest,
    res: Response,
    next: NextFunction
): Promise<void> {
    const authHeader = req.headers['authorization'] || req.headers['payment-signature'];

    // Provider wallet address (from .env or config)
    const providerAddress = process.env.PROVIDER_ADDRESS || config$.circle.walletId || '0x0000000000000000000000000000000000000000';

    // Price in USDC (6 decimals)
    const priceUsdc = parseFloat(config$.execution.priceUsdc);
    const priceWei = BigInt(Math.floor(priceUsdc * 1_000_000));

    // ════════════════════════════════════════════════════════════
    // SCENARIO 1: No Payment - Return 402 Challenge
    // ════════════════════════════════════════════════════════════

    if (!authHeader || typeof authHeader !== 'string') {
        const nonce = uuidv4();
        const expiresAt = Math.floor(Date.now() / 1000) + 300; // 5 minutes

        const paymentReq: PaymentRequirement = {
            network: `eip155:${config$.arc.chainId}`,
            token: USDC_ADDRESS,
            recipient: providerAddress,
            amount: priceWei.toString(),
            nonce,
            expiresAt,
        };

        // Store nonce with expiry for verification
        usedNonces.set(nonce, expiresAt);
        setTimeout(() => usedNonces.delete(nonce), 5 * 60 * 1000);

        res.setHeader('WWW-Authenticate', `x402 ${encodePaymentRequirement(paymentReq)}`);
        res.setHeader('X-Payment-Required', 'true');

        res.status(402).json({
            error: 'Payment Required',
            code: 'PAYMENT_REQUIRED',
            payment: {
                network: paymentReq.network,
                token: paymentReq.token,
                recipient: paymentReq.recipient,
                amountUsdc: priceUsdc,
                expiresAt: paymentReq.expiresAt,
            },
            instructions: 'Include payment proof in Authorization header as: x402 <base64-encoded-signature>',
        });
        return;
    }

    // ════════════════════════════════════════════════════════════
    // SCENARIO 2: Payment Provided - Verify
    // ════════════════════════════════════════════════════════════

    const paymentSig = decodePaymentSignature(authHeader);

    if (!paymentSig || !paymentSig.txHash) {
        res.status(400).json({
            error: 'Invalid payment signature format',
            code: 'INVALID_PAYMENT',
        });
        return;
    }

    if (!paymentSig.nonce) {
        res.status(400).json({
            error: 'Missing payment nonce',
            code: 'MISSING_NONCE',
        });
        return;
    }

    const nonceExpiry = usedNonces.get(paymentSig.nonce);
    if (!nonceExpiry) {
        res.status(403).json({
            error: 'Unknown or expired payment nonce',
            code: 'INVALID_NONCE',
        });
        return;
    }

    const now = Math.floor(Date.now() / 1000);
    if (nonceExpiry < now) {
        usedNonces.delete(paymentSig.nonce);
        res.status(403).json({
            error: 'Payment nonce expired',
            code: 'NONCE_EXPIRED',
        });
        return;
    }

    // Check for replay attack
    if (usedTxHashes.has(paymentSig.txHash)) {
        res.status(403).json({
            error: 'Payment already used (replay attack prevented)',
            code: 'REPLAY_ATTACK',
        });
        return;
    }

    // Verify on-chain
    const verification = await verifyPaymentOnArc(
        paymentSig.txHash,
        providerAddress,
        priceWei
    );

    if (!verification.valid) {
        res.status(403).json({
            error: 'Payment verification failed',
            code: 'PAYMENT_INVALID',
            reason: verification.reason,
        });
        return;
    }

    // Mark transaction and nonce as used
    usedTxHashes.add(paymentSig.txHash);
    usedNonces.delete(paymentSig.nonce);

    // Attach payment info to request
    req.paymentTxHash = paymentSig.txHash;
    req.paymentNonce = paymentSig.nonce;

    console.log(`[x402] Payment verified: ${paymentSig.txHash}`);

    next();
}
