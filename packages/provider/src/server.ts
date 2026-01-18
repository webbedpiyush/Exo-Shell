/**
 * ExoShell Provider Server
 * Main entry point for the compute provider
 */

import express from 'express';
import cors from 'cors';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer } from 'http';
import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { v4 as uuidv4 } from 'uuid';

import { config$ } from './config.js';
import { semanticFirewall } from './middleware/semanticFirewall.js';
import { x402Middleware, type PaymentVerifiedRequest } from './middleware/x402Middleware.js';
import { executeCode, checkDockerHealth } from './services/dockerExecutor.js';
import { setBroadcaster } from './services/broadcast.js';
import { ethers } from 'ethers';
import type { HealthResponse, ProviderInfo } from '@exoshell/shared';

// ══════════════════════════════════════════════════════════════
// Express App Setup
// ══════════════════════════════════════════════════════════════

const app: express.Application = express();
const httpServer = createServer(app);

app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Global execution control (emergency stop)
let executionEnabled = true;

function getCircuitBreakerStatus(): { active: boolean; reason?: string; triggeredAt?: number } | undefined {
    try {
        const stateDir = process.env.EXOSHELL_STATE_DIR || process.cwd();
        const stateFile = resolve(stateDir, '.exoshell', 'circuit-breaker.json');
        if (!existsSync(stateFile)) {
            return undefined;
        }
        const raw = readFileSync(stateFile, 'utf-8');
        const parsed = JSON.parse(raw) as { active: boolean; reason?: string; triggeredAt?: number };
        if (typeof parsed.active !== 'boolean') {
            return undefined;
        }
        return parsed;
    } catch {
        return undefined;
    }
}

function getPolicyState():
    | {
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
    | undefined {
    try {
        const stateDir = process.env.EXOSHELL_STATE_DIR || process.cwd();
        const stateFile = resolve(stateDir, '.exoshell', 'policy-state.json');
        if (!existsSync(stateFile)) {
            return undefined;
        }
        const raw = readFileSync(stateFile, 'utf-8');
        const parsed = JSON.parse(raw) as {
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
        if (!parsed || typeof parsed.dailySpendUsdc !== 'number') {
            return undefined;
        }
        return parsed;
    } catch {
        return undefined;
    }
}

// ══════════════════════════════════════════════════════════════
// WebSocket for Real-time Output Streaming
// ══════════════════════════════════════════════════════════════

const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

const clients = new Map<string, WebSocket>();

wss.on('connection', (ws, _req) => {
    const clientId = uuidv4();
    clients.set(clientId, ws);
    console.log(`[WS] Client connected: ${clientId}`);

    ws.on('close', () => {
        clients.delete(clientId);
        console.log(`[WS] Client disconnected: ${clientId}`);
    });
});

function broadcastToClients(event: string, data: unknown): void {
    const message = JSON.stringify({ event, data, timestamp: Date.now() });
    clients.forEach((ws) => {
        if (ws.readyState === WebSocket.OPEN) {
            ws.send(message);
        }
    });
}

setBroadcaster(broadcastToClients);

// ══════════════════════════════════════════════════════════════
// Routes
// ══════════════════════════════════════════════════════════════

// Health Check
app.get('/health', async (_req, res) => {
    const dockerHealthy = await checkDockerHealth();
    let balance = '0.00';
    const address = config$.circle.walletId || 'not-configured';

    // Fetch balance if address is configured
    if (address && address.startsWith('0x')) {
        try {
            const provider = new ethers.JsonRpcProvider(config$.arc.rpcUrl);
            const rawBalance = await provider.getBalance(address);
            balance = ethers.formatUnits(rawBalance, 6);
        } catch (e) {
            console.error('Failed to fetch balance:', e);
        }
    }

    const providerInfo = {
        address,
        stakedAmount: config$.execution.stakeAmountUsdc,
        reputation: 100,
        jobsCompleted: 0,
        priceUsdc: config$.execution.priceUsdc,
        balance,
        languages: ['python', 'javascript', 'bash'],
    } as unknown as ProviderInfo;

    const response: HealthResponse = {
        status: dockerHealthy ? 'ok' : 'degraded',
        version: '0.1.0',
        uptime: process.uptime(),
        provider: providerInfo,
        executionEnabled,
        circuitBreaker: getCircuitBreakerStatus(),
        policyState: getPolicyState(),
    };

    res.json(response);
});

// Provider Info
app.get('/info', (_req, res) => {
    res.json({
        name: 'ExoShell Provider',
        version: '0.1.0',
        chainId: config$.arc.chainId,
        priceUsdc: config$.execution.priceUsdc,
        supportedLanguages: ['python', 'javascript', 'bash'],
        maxExecutionTimeMs: config$.execution.maxTimeMs,
        documentation: 'https://exoshell.io/docs',
    });
});

// Control endpoints for emergency stop
app.post('/control/pause', (_req, res) => {
    executionEnabled = false;
    broadcastToClients('control:paused', { executionEnabled });
    res.json({ success: true, executionEnabled });
});

app.post('/control/resume', (_req, res) => {
    executionEnabled = true;
    broadcastToClients('control:resumed', { executionEnabled });
    res.json({ success: true, executionEnabled });
});

// Execute Code - Protected by Semantic Firewall + x402
app.post(
    '/execute',
    semanticFirewall,
    x402Middleware,
    async (req: PaymentVerifiedRequest, res) => {
        if (!executionEnabled) {
            res.status(423).json({
                success: false,
                error: 'Execution paused by provider',
                code: 'EXECUTION_PAUSED',
            });
            return;
        }

        const jobId = uuidv4();

        try {
            // Broadcast job start
            broadcastToClients('job:start', {
                jobId,
                language: req.executionRequest?.language,
                paymentTxHash: req.paymentTxHash,
                securityAudit: req.securityAudit,
            });

            console.log(`[EXECUTE] Starting job ${jobId}`);

            const result = await executeCode({
                request: req.executionRequest!,
                paymentTxHash: req.paymentTxHash!,
                jobId,
            });

            // Broadcast job completion
            broadcastToClients('job:complete', {
                jobId,
                success: result.success,
                executionTimeMs: result.executionTimeMs,
            });

            res.json({
                success: true,
                jobId,
                result: {
                    stdout: result.stdout,
                    stderr: result.stderr,
                    exitCode: result.exitCode,
                    executionTimeMs: result.executionTimeMs,
                },
                receipt: result.receipt,
                explorer: `${config$.arc.explorerUrl}/tx/${req.paymentTxHash}`,
            });
        } catch (error) {
            const errorMessage = error instanceof Error ? error.message : 'Execution failed';

            broadcastToClients('job:error', { jobId, error: errorMessage });

            res.status(500).json({
                success: false,
                jobId,
                error: errorMessage,
                code: 'EXECUTION_FAILED',
            });
        }
    }
);

// ══════════════════════════════════════════════════════════════
// Error Handling
// ══════════════════════════════════════════════════════════════

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[ERROR]', err);
    res.status(500).json({
        error: 'Internal server error',
        code: 'INTERNAL_ERROR',
    });
});

// ══════════════════════════════════════════════════════════════
// Server Startup
// ══════════════════════════════════════════════════════════════

const port = config$.port;

httpServer.listen(port, config$.host, async () => {
    console.log('');
    console.log('╔═══════════════════════════════════════════════════════════╗');
    console.log('║           🐚 ExoShell Provider Starting                   ║');
    console.log('╠═══════════════════════════════════════════════════════════╣');
    console.log(`║  HTTP Server: http://${config$.host}:${port}                       ║`);
    console.log(`║  WebSocket:   ws://${config$.host}:${port}/ws                      ║`);
    console.log(`║  Arc Network: Chain ID ${config$.arc.chainId}                       ║`);
    console.log(`║  Price:       ${config$.execution.priceUsdc} USDC per execution                ║`);
    console.log('╠═══════════════════════════════════════════════════════════╣');

    const dockerHealthy = await checkDockerHealth();
    console.log(`║  Docker:      ${dockerHealthy ? '✓ Connected' : '✗ Not Available'}                          ║`);
    console.log(`║  Gemini:      ${config$.gemini.apiKey ? '✓ Configured' : '⚠ Not Configured (Dev Mode)'}              ║`);
    console.log(`║  Circle:      ${config$.circle.apiKey ? '✓ Configured' : '⚠ Not Configured (Dev Mode)'}              ║`);
    console.log('╚═══════════════════════════════════════════════════════════╝');
    console.log('');
});

export { app, httpServer };
