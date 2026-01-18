/**
 * Policy State Persistence (demo)
 * Stores daily spend, last recipient, and violations.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';

export interface PolicyState {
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
}

const stateDir = process.env.EXOSHELL_STATE_DIR || process.cwd();
const stateFile = resolve(stateDir, '.exoshell', 'policy-state.json');

function ensureStateDir(): void {
    const dir = resolve(stateDir, '.exoshell');
    if (!existsSync(dir)) {
        mkdirSync(dir, { recursive: true });
    }
}

function currentDay(): string {
    return new Date().toISOString().slice(0, 10);
}

export function getPolicyState(): PolicyState {
    try {
        if (!existsSync(stateFile)) {
            return {
                day: currentDay(),
                dailySpendUsdc: 0,
                violationCount: 0,
                updatedAt: Date.now(),
            };
        }
        const raw = readFileSync(stateFile, 'utf-8');
        const parsed = JSON.parse(raw) as PolicyState;
        if (!parsed || typeof parsed.dailySpendUsdc !== 'number') {
            throw new Error('Invalid policy state');
        }
        return parsed;
    } catch {
        return {
            day: currentDay(),
            dailySpendUsdc: 0,
            violationCount: 0,
            updatedAt: Date.now(),
        };
    }
}

export function recordPolicySpend(recipient: string, amountUsdc: string): PolicyState {
    const amount = parseFloat(amountUsdc);
    const now = Date.now();
    const day = currentDay();
    const prev = getPolicyState();
    const dailySpendUsdc = prev.day === day ? prev.dailySpendUsdc + amount : amount;

    const next: PolicyState = {
        ...prev,
        day,
        dailySpendUsdc: Number.isFinite(dailySpendUsdc) ? dailySpendUsdc : prev.dailySpendUsdc,
        lastRecipient: recipient,
        updatedAt: now,
    };
    ensureStateDir();
    writeFileSync(stateFile, JSON.stringify(next, null, 2));
    return next;
}

export function recordPolicyViolation(
    reason: string,
    recipient?: string,
    amountUsdc?: string
): PolicyState {
    const now = Date.now();
    const prev = getPolicyState();
    const next: PolicyState = {
        ...prev,
        violationCount: prev.violationCount + 1,
        lastViolation: {
            reason,
            recipient,
            amountUsdc,
            timestamp: now,
        },
        updatedAt: now,
    };
    ensureStateDir();
    writeFileSync(stateFile, JSON.stringify(next, null, 2));
    return next;
}
