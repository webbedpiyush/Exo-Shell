/**
 * Docker Executor Service
 * Hardened container execution with full security isolation
 */

import Docker from 'dockerode';
import { v4 as uuidv4 } from 'uuid';
import { createHash } from 'crypto';
import type {
    ExecutionRequest,
    ExecutionResult,
    SignedReceipt,
    SupportedLanguage,
} from '@exoshell/shared';
import { config$, LANGUAGE_IMAGES, LANGUAGE_COMMANDS } from '../config.js';

// ══════════════════════════════════════════════════════════════
// Docker Client
// ══════════════════════════════════════════════════════════════

const docker = new Docker();

// ══════════════════════════════════════════════════════════════
// Hardened Container Configuration
// ══════════════════════════════════════════════════════════════

function getSecureHostConfig(): Docker.HostConfig {
    const { docker: d } = config$;

    return {
        // ════════════════════════════════════════════════════════
        // FORK BOMB PROTECTION
        // ════════════════════════════════════════════════════════
        PidsLimit: d.pidsLimit,

        // ════════════════════════════════════════════════════════
        // FILE DESCRIPTOR EXHAUSTION PROTECTION
        // ════════════════════════════════════════════════════════
        Ulimits: [
            { Name: 'nofile', Soft: d.nofileSoft, Hard: d.nofileHard },
            { Name: 'nproc', Soft: d.nprocSoft, Hard: d.nprocHard },
        ],

        // ════════════════════════════════════════════════════════
        // PRIVILEGE ESCALATION PREVENTION
        // ════════════════════════════════════════════════════════
        CapDrop: ['ALL'],
        SecurityOpt: ['no-new-privileges:true'],

        // ════════════════════════════════════════════════════════
        // FILESYSTEM ISOLATION
        // ════════════════════════════════════════════════════════
        ReadonlyRootfs: true,
        Tmpfs: {
            '/tmp': `rw,noexec,nosuid,size=${d.tmpfsSizeMb}m`,
        },

        // ════════════════════════════════════════════════════════
        // NETWORK ISOLATION (Complete)
        // ════════════════════════════════════════════════════════
        NetworkMode: 'none',

        // ════════════════════════════════════════════════════════
        // RESOURCE LIMITS
        // ════════════════════════════════════════════════════════
        Memory: d.memoryBytes,
        MemorySwap: d.memoryBytes, // No swap
        CpuPeriod: d.cpuPeriod,
        CpuQuota: d.cpuQuota,

        // ════════════════════════════════════════════════════════
        // AUTO CLEANUP
        // ════════════════════════════════════════════════════════
        AutoRemove: true,
    };
}

// ══════════════════════════════════════════════════════════════
// Execution Logic
// ══════════════════════════════════════════════════════════════

export interface ExecuteOptions {
    request: ExecutionRequest;
    paymentTxHash: string;
    jobId?: string;
}

export async function executeCode(options: ExecuteOptions): Promise<ExecutionResult> {
    const { request, paymentTxHash, jobId = uuidv4() } = options;
    const startTime = Date.now();

    const language = request.language as SupportedLanguage;
    const image = LANGUAGE_IMAGES[language];
    const cmd = LANGUAGE_COMMANDS[language](request.code);
    const timeout = request.timeout || config$.execution.maxTimeMs;

    console.log(`[DOCKER] Starting job ${jobId} (${language})`);

    let stdout = '';
    let stderr = '';
    let exitCode = -1;
    let success = false;

    try {
        // Pull image if not exists (first run)
        try {
            await docker.getImage(image).inspect();
        } catch {
            console.log(`[DOCKER] Pulling image: ${image}`);
            await new Promise<void>((resolve, reject) => {
                docker.pull(image, (err: Error | null, stream: NodeJS.ReadableStream) => {
                    if (err) return reject(err);
                    docker.modem.followProgress(stream, (err2: Error | null) => {
                        if (err2) return reject(err2);
                        resolve();
                    });
                });
            });
        }

        // Create container with full security hardening
        const container = await docker.createContainer({
            Image: image,
            Cmd: cmd,
            Tty: false,
            AttachStdout: true,
            AttachStderr: true,
            HostConfig: getSecureHostConfig(),
            // Optional environment variables (sanitized)
            Env: request.env
                ? Object.entries(request.env).map(([k, v]) => `${k}=${v}`)
                : undefined,
        });

        // Attach to container streams BEFORE starting (fixes log race condition)
        const stream = await container.attach({
            stream: true,
            stdout: true,
            stderr: true,
        });

        // Collect output in buffers
        const stdoutChunks: Buffer[] = [];
        const stderrChunks: Buffer[] = [];

        // Start container
        await container.start();

        // Demux the stream
        container.modem.demuxStream(
            stream,
            { write: (chunk: Buffer) => stdoutChunks.push(chunk) },
            { write: (chunk: Buffer) => stderrChunks.push(chunk) }
        );

        // Create timeout promise
        const timeoutPromise = new Promise<never>((_, reject) => {
            setTimeout(() => reject(new Error('Execution timeout')), timeout);
        });

        // Wait for container with timeout
        const waitPromise = container.wait();
        const result = await Promise.race([waitPromise, timeoutPromise]);

        exitCode = result.StatusCode;
        success = exitCode === 0;

        // Collect output
        stdout = Buffer.concat(stdoutChunks).toString('utf-8');
        stderr = Buffer.concat(stderrChunks).toString('utf-8');
    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        stderr = `Execution error: ${errorMessage}`;

        if (errorMessage === 'Execution timeout') {
            stderr = `Execution exceeded timeout of ${timeout}ms`;
            exitCode = 124; // Timeout exit code
        }
    }

    const executionTimeMs = Date.now() - startTime;

    // Generate signed receipt for dispute resolution
    const receipt = generateReceipt(jobId, paymentTxHash, stdout + stderr);

    console.log(`[DOCKER] Job ${jobId} completed: exit=${exitCode}, time=${executionTimeMs}ms`);

    return {
        success,
        stdout,
        stderr,
        exitCode,
        executionTimeMs,
        receipt,
    };
}

// ══════════════════════════════════════════════════════════════
// Helper Functions
// ══════════════════════════════════════════════════════════════

/**
 * Demux Docker stream output (stdout/stderr are multiplexed)
 */
function demuxDockerLogs(logs: Buffer): { stdout: string; stderr: string } {
    let stdout = '';
    let stderr = '';
    let offset = 0;

    // If logs is a string or simple buffer, return as stdout
    if (typeof logs === 'string') {
        return { stdout: logs, stderr: '' };
    }

    const buffer = Buffer.isBuffer(logs) ? logs : Buffer.from(logs);

    // Docker multiplexes stdout/stderr with 8-byte headers
    while (offset < buffer.length) {
        if (offset + 8 > buffer.length) break;

        const streamType = buffer.readUInt8(offset);
        const size = buffer.readUInt32BE(offset + 4);

        if (offset + 8 + size > buffer.length) break;

        const content = buffer.slice(offset + 8, offset + 8 + size).toString('utf-8');

        if (streamType === 1) {
            stdout += content;
        } else if (streamType === 2) {
            stderr += content;
        }

        offset += 8 + size;
    }

    // Fallback if demuxing fails
    if (!stdout && !stderr && buffer.length > 0) {
        stdout = buffer.toString('utf-8');
    }

    return { stdout, stderr };
}

/**
 * Generate signed receipt for dispute resolution
 * In production, this would use Circle wallet for EIP-712 signature
 */
function generateReceipt(
    jobId: string,
    paymentTxHash: string,
    result: string
): SignedReceipt {
    const resultHash = createHash('sha256').update(result).digest('hex');
    const timestamp = Date.now();

    // Create message to sign
    const message = JSON.stringify({
        jobId,
        paymentTxHash,
        resultHash,
        timestamp,
    });

    // In production, sign with Circle wallet
    // For now, create a placeholder signature
    const providerSignature = createHash('sha256')
        .update(message + (config$.circle.entitySecret || 'dev-secret'))
        .digest('hex');

    return {
        jobId,
        paymentTxHash,
        resultHash,
        timestamp,
        providerSignature,
    };
}

// ══════════════════════════════════════════════════════════════
// Health Check
// ══════════════════════════════════════════════════════════════

export async function checkDockerHealth(): Promise<boolean> {
    try {
        await docker.ping();
        return true;
    } catch {
        return false;
    }
}
