/**
 * Circuit Breaker
 * Locks payments on repeated or dangerous policy violations.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';

export interface CircuitBreakerState {
    active: boolean;
    reason?: string;
    triggeredAt?: number;
}

const stateDir = process.env.EXOSHELL_STATE_DIR || process.cwd();
const stateFile = resolve(stateDir, '.exoshell', 'circuit-breaker.json');

function ensureStateDir(): void {
    const dir = resolve(stateDir, '.exoshell');
    if (!existsSync(dir)) {
        mkdirSync(dir, { recursive: true });
    }
}

export function getCircuitBreakerState(): CircuitBreakerState {
    try {
        if (!existsSync(stateFile)) {
            return { active: false };
        }
        const raw = readFileSync(stateFile, 'utf-8');
        const parsed = JSON.parse(raw) as CircuitBreakerState;
        if (typeof parsed.active !== 'boolean') {
            return { active: false };
        }
        return parsed;
    } catch {
        return { active: false };
    }
}

export function isCircuitBreakerActive(): boolean {
    return getCircuitBreakerState().active === true;
}

export function triggerCircuitBreaker(reason: string): CircuitBreakerState {
    const state: CircuitBreakerState = {
        active: true,
        reason,
        triggeredAt: Date.now(),
    };
    ensureStateDir();
    writeFileSync(stateFile, JSON.stringify(state, null, 2));
    return state;
}

export function clearCircuitBreaker(): CircuitBreakerState {
    const state: CircuitBreakerState = {
        active: false,
    };
    ensureStateDir();
    writeFileSync(stateFile, JSON.stringify(state, null, 2));
    return state;
}
