/**
 * x402 Client
 * Handles the x402 payment handshake from the buyer (agent) side
 */

import axios, { type AxiosError, type AxiosInstance } from 'axios';
import type { PaymentSignature, ExecutionRequest, ExecutionResult } from '@exoshell/shared';
import { walletService } from './walletAdapter.js';
import { agentConfig } from '../config.js';

// ══════════════════════════════════════════════════════════════
// Types
// ══════════════════════════════════════════════════════════════

export interface ExecuteResult {
    success: boolean;
    result?: ExecutionResult;
    error?: string;
    paymentTxHash?: string;
    amountPaidUsdc?: string;
}

interface PaymentRequiredError {
    payment: {
        network: string;
        token: string;
        recipient: string;
        amountUsdc: number;
        expiresAt: number;
    };
}

interface PaymentRequirementHeader {
    nonce: string;
}

// ══════════════════════════════════════════════════════════════
// x402 Client Class
// ══════════════════════════════════════════════════════════════

export class X402Client {
    private httpClient: AxiosInstance;
    private providerUrl: string;

    constructor(providerUrl?: string) {
        this.providerUrl = providerUrl || agentConfig.provider.url;
        this.httpClient = axios.create({
            baseURL: this.providerUrl,
            timeout: 60000, // 60s for execution
        });
    }

    /**
     * Execute code on the remote provider
     * Handles the full x402 handshake automatically
     */
    async execute(request: ExecutionRequest): Promise<ExecuteResult> {
        console.log(`[x402] Requesting execution: ${request.language}`);

        try {
            // Step 1: Initial request (will get 402)
            const response = await this.httpClient.post('/execute', request);

            // If we get here without 402, payment was somehow skipped (dev mode?)
            return {
                success: true,
                result: response.data.result,
            };
        } catch (error) {
            const axiosError = error as AxiosError<PaymentRequiredError>;

            // Step 2: Handle 402 Payment Required
            if (axiosError.response?.status === 402) {
                return this.handlePaymentRequired(request, axiosError);
            }

            // Other errors
            const message = axiosError.response?.data
                ? JSON.stringify(axiosError.response.data)
                : axiosError.message;

            console.error(`[x402] Request failed:`, message);

            return {
                success: false,
                error: message,
            };
        }
    }

    /**
     * Handle 402 Payment Required response
     */
    private async handlePaymentRequired(
        originalRequest: ExecutionRequest,
        error: AxiosError<PaymentRequiredError>
    ): Promise<ExecuteResult> {
        const startTimeMs = Date.now();
        const paymentInfo = error.response?.data?.payment;
        const headerNonce = this.extractNonceFromHeader(
            error.response?.headers?.['www-authenticate']
        );

        if (!paymentInfo) {
            return {
                success: false,
                error: 'Invalid 402 response: missing payment info',
            };
        }

        console.log(`[x402] Payment required: ${paymentInfo.amountUsdc} USDC`);
        console.log(`[x402] Recipient: ${paymentInfo.recipient}`);

        // Check budget
        if (paymentInfo.amountUsdc > agentConfig.budget.maxPerJobUsdc) {
            return {
                success: false,
                error: `Price ${paymentInfo.amountUsdc} USDC exceeds budget limit ${agentConfig.budget.maxPerJobUsdc} USDC`,
            };
        }

        // Check expiration
        const now = Math.floor(Date.now() / 1000);
        if (paymentInfo.expiresAt < now) {
            return {
                success: false,
                error: 'Payment requirement expired',
            };
        }

        // Step 3: Execute payment
        const paymentResult = await walletService.sendPayment(
            paymentInfo.recipient,
            paymentInfo.amountUsdc.toString(),
            `x402 payment for remote code execution (${originalRequest.language})`
        );

        if (!paymentResult.success) {
            return {
                success: false,
                error: `Payment failed: ${paymentResult.error}`,
            };
        }

        console.log(`[x402] Payment sent: ${paymentResult.txHash}`);

        // Step 4: Create payment signature
        const paymentSig: PaymentSignature = {
            txHash: paymentResult.txHash,
            nonce: headerNonce || '',
            timestamp: Date.now(),
        };

        const authHeader = `x402 ${Buffer.from(JSON.stringify(paymentSig)).toString('base64')}`;

        // Step 5: Retry with payment proof
        console.log(`[x402] Retrying with payment proof...`);

        try {
            const response = await this.httpClient.post('/execute', originalRequest, {
                headers: {
                    Authorization: authHeader,
                },
            });

            const elapsedMs = Date.now() - startTimeMs;
            console.log(`[x402] Pay → deliver in ${elapsedMs}ms`);
            console.log(`[x402] Execution successful!`);

            return {
                success: true,
                result: response.data.result,
                paymentTxHash: paymentResult.txHash,
                amountPaidUsdc: paymentInfo.amountUsdc.toString(),
            };
        } catch (retryError) {
            const retryAxiosError = retryError as AxiosError;
            const message = retryAxiosError.response?.data
                ? JSON.stringify(retryAxiosError.response.data)
                : retryAxiosError.message;

            return {
                success: false,
                error: `Execution failed after payment: ${message}`,
                paymentTxHash: paymentResult.txHash,
                amountPaidUsdc: paymentInfo.amountUsdc.toString(),
            };
        }
    }

    /**
     * Get provider info
     */
    async getProviderInfo(): Promise<unknown> {
        const response = await this.httpClient.get('/info');
        return response.data;
    }

    /**
     * Check provider health
     */
    async checkHealth(): Promise<boolean> {
        try {
            const response = await this.httpClient.get('/health');
            return response.data?.status === 'ok';
        } catch {
            return false;
        }
    }

    /**
     * Extract nonce from WWW-Authenticate x402 header
     */
    private extractNonceFromHeader(headerValue?: string): string | null {
        if (!headerValue) return null;
        const trimmed = headerValue.trim();
        if (!trimmed.startsWith('x402 ')) return null;
        const token = trimmed.slice('x402 '.length);
        try {
            const decoded = Buffer.from(token, 'base64').toString('utf-8');
            const parsed = JSON.parse(decoded) as PaymentRequirementHeader;
            if (parsed && typeof parsed.nonce === 'string' && parsed.nonce.length > 0) {
                return parsed.nonce;
            }
        } catch {
            return null;
        }
        return null;
    }
}

// Singleton instance
export const x402Client = new X402Client();
