/**
 * Transaction Policy Engine
 * Guards agent payments against rate limits, caps, and allowlists.
 */

import { ethers } from 'ethers';
import { agentConfig } from '../config.js';
import { getCircuitBreakerState, triggerCircuitBreaker } from './circuitBreaker.js';
import { recordPolicyViolation } from './policyState.js';

export interface PolicyCheckInput {
    recipient: string;
    amountUsdc: string;
}

export interface PolicyCheckResult {
    allowed: boolean;
    reason?: string;
    flags?: string[];
}

const velocityWindowMs = parseInt(process.env.POLICY_VELOCITY_WINDOW_MS || '60000', 10);
const maxTxPerRecipient = parseInt(process.env.POLICY_MAX_TX_PER_RECIPIENT || '3', 10);
const maxDailyUsdc = parseFloat(
    process.env.POLICY_MAX_DAILY_USDC || String(agentConfig.budget.maxDailyUsdc)
);
const maxPerTxUsdc = parseFloat(
    process.env.POLICY_MAX_PER_TX_USDC || String(agentConfig.budget.maxPerJobUsdc)
);
const blockUnknownRecipients =
    (process.env.POLICY_BLOCK_UNKNOWN_RECIPIENTS || 'false').toLowerCase() === 'true';

const allowList = parseAllowList();

const recipientHistory = new Map<string, number[]>();
let dailySpend = { day: currentDay(), amount: 0 };

function currentDay(): string {
    return new Date().toISOString().slice(0, 10);
}

function parseAllowList(): Set<string> {
    const raw = process.env.POLICY_ALLOWLIST || '';
    const items = raw
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);

    const normalized = new Set<string>();
    for (const item of items) {
        try {
            normalized.add(ethers.getAddress(item).toLowerCase());
        } catch {
            // Ignore invalid entries
        }
    }
    return normalized;
}

function pruneHistory(timestamps: number[], now: number): number[] {
    if (!velocityWindowMs || velocityWindowMs <= 0) return [];
    return timestamps.filter((t) => now - t < velocityWindowMs);
}

export function checkTransactionPolicy(input: PolicyCheckInput): PolicyCheckResult {
    const flags: string[] = [];
    const breaker = getCircuitBreakerState();
    if (breaker.active) {
        recordPolicyViolation(`Circuit breaker active: ${breaker.reason || 'policy lock'}`, input.recipient, input.amountUsdc);
        return {
            allowed: false,
            reason: `Circuit breaker active: ${breaker.reason || 'policy lock'}`,
        };
    }

    const amount = Number.parseFloat(input.amountUsdc);
    if (!Number.isFinite(amount) || amount <= 0) {
        return { allowed: false, reason: 'Invalid amount' };
    }

    if (Number.isFinite(maxPerTxUsdc) && amount > maxPerTxUsdc) {
        triggerCircuitBreaker('Per-transaction limit exceeded');
        recordPolicyViolation('Per-transaction limit exceeded', input.recipient, input.amountUsdc);
        return {
            allowed: false,
            reason: `Amount ${amount} USDC exceeds per-transaction limit ${maxPerTxUsdc} USDC`,
        };
    }

    const recipient = input.recipient.toLowerCase();

    if (allowList.size > 0 && !allowList.has(recipient)) {
        if (blockUnknownRecipients) {
            return {
                allowed: false,
                reason: `Recipient ${recipient} not in allowlist`,
            };
        }
        flags.push('RECIPIENT_NOT_ALLOWLISTED');
    }

    if (Number.isFinite(maxTxPerRecipient) && maxTxPerRecipient > 0) {
        const now = Date.now();
        const history = pruneHistory(recipientHistory.get(recipient) || [], now);

        if (history.length >= maxTxPerRecipient) {
            triggerCircuitBreaker('Velocity limit exceeded');
            recordPolicyViolation('Velocity limit exceeded', input.recipient, input.amountUsdc);
            return {
                allowed: false,
                reason: `Velocity limit exceeded for recipient ${recipient}`,
            };
        }
    }

    const today = currentDay();
    if (dailySpend.day !== today) {
        dailySpend = { day: today, amount: 0 };
    }

    if (Number.isFinite(maxDailyUsdc) && dailySpend.amount + amount > maxDailyUsdc) {
        triggerCircuitBreaker('Daily spending limit exceeded');
        recordPolicyViolation('Daily spending limit exceeded', input.recipient, input.amountUsdc);
        return {
            allowed: false,
            reason: `Daily limit exceeded: ${dailySpend.amount + amount} > ${maxDailyUsdc} USDC`,
        };
    }

    return { allowed: true, flags };
}

export function recordSuccessfulPayment(input: PolicyCheckInput): void {
    const amount = Number.parseFloat(input.amountUsdc);
    if (!Number.isFinite(amount) || amount <= 0) return;

    const recipient = input.recipient.toLowerCase();
    const now = Date.now();

    const history = pruneHistory(recipientHistory.get(recipient) || [], now);
    history.push(now);
    recipientHistory.set(recipient, history);

    const today = currentDay();
    if (dailySpend.day !== today) {
        dailySpend = { day: today, amount: 0 };
    }
    dailySpend.amount += amount;
}
