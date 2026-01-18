/**
 * Session Key Manager (demo)
 * Off-chain session key with spend limits and expiry.
 */

import { randomBytes } from 'crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';

export interface SessionKeyState {
    token: string;
    createdAt: number;
    expiresAt: number;
    maxSpendUsdc: number;
    maxTx: number;
    spentUsdc: number;
    txCount: number;
}

const stateDir = process.env.EXOSHELL_STATE_DIR || process.cwd();
const stateFile = resolve(stateDir, '.exoshell', 'session-key.json');

const required = (process.env.SESSION_KEY_REQUIRED || 'false').toLowerCase() === 'true';
const maxSpendUsdc = parseFloat(process.env.SESSION_KEY_MAX_USDC || '1');
const maxTx = parseInt(process.env.SESSION_KEY_MAX_TX || '5', 10);
const ttlSec = parseInt(process.env.SESSION_KEY_TTL_SEC || '3600', 10);

function ensureStateDir(): void {
    const dir = resolve(stateDir, '.exoshell');
    if (!existsSync(dir)) {
        mkdirSync(dir, { recursive: true });
    }
}

export function createSessionKey(): SessionKeyState {
    const token = randomBytes(16).toString('hex');
    const now = Date.now();
    const state: SessionKeyState = {
        token,
        createdAt: now,
        expiresAt: now + ttlSec * 1000,
        maxSpendUsdc,
        maxTx,
        spentUsdc: 0,
        txCount: 0,
    };
    ensureStateDir();
    writeFileSync(stateFile, JSON.stringify(state, null, 2));
    return state;
}

export function getSessionKeyState(): SessionKeyState | null {
    try {
        if (!existsSync(stateFile)) return null;
        const raw = readFileSync(stateFile, 'utf-8');
        const parsed = JSON.parse(raw) as SessionKeyState;
        if (!parsed || typeof parsed.token !== 'string') return null;
        return parsed;
    } catch {
        return null;
    }
}

export function isSessionKeyRequired(): boolean {
    return required;
}

export function validateSessionKey(): { valid: boolean; reason?: string; state?: SessionKeyState } {
    const state = getSessionKeyState();
    if (!state) {
        return { valid: !required, reason: required ? 'Session key missing' : undefined };
    }

    const token = process.env.SESSION_KEY_TOKEN;
    if (required && (!token || token !== state.token)) {
        return { valid: false, reason: 'Invalid session key token' };
    }

    if (Date.now() > state.expiresAt) {
        return { valid: false, reason: 'Session key expired' };
    }

    return { valid: true, state };
}

export function checkSessionLimits(amountUsdc: string): { allowed: boolean; reason?: string; state?: SessionKeyState } {
    const validation = validateSessionKey();
    if (!validation.valid) return { allowed: false, reason: validation.reason };
    const state = validation.state;
    if (!state) return { allowed: true };

    const amount = parseFloat(amountUsdc);
    if (!Number.isFinite(amount) || amount <= 0) {
        return { allowed: false, reason: 'Invalid amount' };
    }

    if (state.txCount + 1 > state.maxTx) {
        return { allowed: false, reason: 'Session transaction limit exceeded', state };
    }

    if (state.spentUsdc + amount > state.maxSpendUsdc) {
        return { allowed: false, reason: 'Session spending limit exceeded', state };
    }

    return { allowed: true, state };
}

export function recordSessionSpend(amountUsdc: string): SessionKeyState | null {
    const state = getSessionKeyState();
    if (!state) return null;
    const amount = parseFloat(amountUsdc);
    if (!Number.isFinite(amount) || amount <= 0) return state;

    const next: SessionKeyState = {
        ...state,
        spentUsdc: state.spentUsdc + amount,
        txCount: state.txCount + 1,
    };
    ensureStateDir();
    writeFileSync(stateFile, JSON.stringify(next, null, 2));
    return next;
}
