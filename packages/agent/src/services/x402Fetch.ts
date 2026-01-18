/**
 * x402 Fetch Wrapper
 * Generic HTTP client that automatically handles x402 payments.
 */

import axios, { type AxiosError, type AxiosInstance, type AxiosRequestConfig } from 'axios';
import { walletService } from './walletAdapter.js';
import { agentConfig } from '../config.js';
import type { PaymentSignature } from '@exoshell/shared';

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

export class X402Fetch {
    private client: AxiosInstance;

    constructor(baseURL?: string) {
        this.client = axios.create({
            baseURL: baseURL || agentConfig.provider.url,
            timeout: 60000,
        });
    }

    async request<T = unknown>(config: AxiosRequestConfig): Promise<T> {
        try {
            const response = await this.client.request<T>(config);
            return response.data;
        } catch (error) {
            const axiosError = error as AxiosError<PaymentRequiredError>;
            if (axiosError.response?.status === 402) {
                return this.handlePaymentRequired<T>(config, axiosError);
            }
            throw error;
        }
    }

    async get<T = unknown>(url: string, config?: AxiosRequestConfig): Promise<T> {
        return this.request<T>({ ...config, method: 'GET', url });
    }

    async post<T = unknown>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
        return this.request<T>({ ...config, method: 'POST', url, data });
    }

    private async handlePaymentRequired<T>(
        originalConfig: AxiosRequestConfig,
        error: AxiosError<PaymentRequiredError>
    ): Promise<T> {
        const paymentInfo = error.response?.data?.payment;
        const headerNonce = this.extractNonceFromHeader(
            error.response?.headers?.['www-authenticate']
        );

        if (!paymentInfo) {
            throw new Error('Invalid 402 response: missing payment info');
        }

        if (paymentInfo.amountUsdc > agentConfig.budget.maxPerJobUsdc) {
            throw new Error(
                `Price ${paymentInfo.amountUsdc} USDC exceeds budget limit ${agentConfig.budget.maxPerJobUsdc} USDC`
            );
        }

        const now = Math.floor(Date.now() / 1000);
        if (paymentInfo.expiresAt < now) {
            throw new Error('Payment requirement expired');
        }

        const paymentResult = await walletService.sendPayment(
            paymentInfo.recipient,
            paymentInfo.amountUsdc.toString(),
            `x402 payment for ${originalConfig.method || 'request'} ${originalConfig.url}`
        );

        if (!paymentResult.success) {
            throw new Error(`Payment failed: ${paymentResult.error}`);
        }

        const paymentSig: PaymentSignature = {
            txHash: paymentResult.txHash,
            nonce: headerNonce || '',
            timestamp: Date.now(),
        };

        const authHeader = `x402 ${Buffer.from(JSON.stringify(paymentSig)).toString('base64')}`;

        const retryConfig: AxiosRequestConfig = {
            ...originalConfig,
            headers: {
                ...(originalConfig.headers || {}),
                Authorization: authHeader,
            },
        };

        const retryResponse = await this.client.request<T>(retryConfig);
        return retryResponse.data;
    }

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

export const x402Fetch = new X402Fetch();
