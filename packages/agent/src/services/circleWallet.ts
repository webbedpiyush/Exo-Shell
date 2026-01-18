/**
 * Circle Wallet Service
 * Abstraction for Circle Developer-Controlled Wallets
 * 
 * Note: In production, use @circle-fin/developer-controlled-wallets SDK
 * For hackathon demo, we use ethers.js with a local wallet
 */

import { ethers } from 'ethers';
import { ARC_TESTNET, type WalletAdapter, type WalletInfo, type TransactionResult } from '@exoshell/shared';
import { agentConfig } from '../config.js';
import {
    auditTransaction,
    checkSessionLimits,
    checkTransactionPolicy,
    recordSessionSpend,
    recordPolicySpend,
    recordSuccessfulPayment,
} from '../policy/index.js';

// ══════════════════════════════════════════════════════════════
// Types
// ══════════════════════════════════════════════════════════════

// ══════════════════════════════════════════════════════════════
// Wallet Service Class (EOA Adapter)
// ══════════════════════════════════════════════════════════════

export class CircleWalletService implements WalletAdapter {
    private provider: ethers.JsonRpcProvider;
    private wallet: ethers.Wallet | ethers.HDNodeWallet | null = null;

    constructor() {
        this.provider = new ethers.JsonRpcProvider(agentConfig.arc.rpcUrl, {
            chainId: agentConfig.arc.chainId,
            name: 'arc-testnet',
        });
        this.provider.pollingInterval = agentConfig.arc.pollingIntervalMs;
    }

    /**
     * Initialize wallet from private key (demo mode)
     * In production, use Circle's Developer-Controlled Wallets API
     */
    async initialize(privateKey?: string): Promise<void> {
        // Priority: passed key > env var > generate new
        const key = privateKey || process.env.AGENT_PRIVATE_KEY;

        if (key) {
            this.wallet = new ethers.Wallet(key, this.provider);
            console.log(`[WALLET] Initialized: ${this.wallet.address}`);
        } else {
            // Generate a new wallet for demo
            const newWallet = ethers.Wallet.createRandom();
            this.wallet = newWallet.connect(this.provider);
            console.log(`[WALLET] Created new wallet: ${this.wallet!.address}`);
            console.log(`[WALLET] Private key (SAVE THIS): ${newWallet.privateKey}`);
            console.log(`[WALLET] Fund this wallet at: ${ARC_TESTNET.faucetUrl}`);
        }
    }

    /**
     * Get wallet address
     */
    getAddress(): string {
        if (!this.wallet) throw new Error('Wallet not initialized');
        return this.wallet.address;
    }

    /**
     * Get wallet balance in USDC
     */
    async getBalance(): Promise<string> {
        if (!this.wallet) throw new Error('Wallet not initialized');

        // On Arc, USDC is native, so we check native balance
        const balance = await this.provider.getBalance(this.wallet.address);

        // USDC has 6 decimals
        return ethers.formatUnits(balance, 6);
    }

    /**
     * Get wallet info
     */
    async getInfo(): Promise<WalletInfo> {
        const address = this.getAddress();
        const balance = await this.getBalance();
        return { address, balance };
    }

    /**
     * Send USDC payment
     */
    async sendPayment(to: string, amountUsdc: string, intent?: string): Promise<TransactionResult> {
        if (!this.wallet) throw new Error('Wallet not initialized');

        try {
            // Validate and checksum the address to prevent ENS lookup
            const toAddress = ethers.getAddress(to);

            // Convert USDC amount to wei (6 decimals)
            const amountWei = ethers.parseUnits(amountUsdc, 6);

            const sessionCheck = checkSessionLimits(amountUsdc);
            if (!sessionCheck.allowed) {
                return {
                    success: false,
                    txHash: '',
                    error: `Session key blocked: ${sessionCheck.reason}`,
                };
            }

            const policyResult = checkTransactionPolicy({
                recipient: toAddress,
                amountUsdc,
            });

            if (!policyResult.allowed) {
                return {
                    success: false,
                    txHash: '',
                    error: `Policy blocked: ${policyResult.reason}`,
                };
            }

            if (policyResult.flags && policyResult.flags.length > 0) {
                console.warn('[WALLET] Policy warnings:', policyResult.flags.join(', '));
            }

            const auditIntent =
                intent ||
                `Pay ${amountUsdc} USDC to ${toAddress} for x402 execution on Arc`;

            const audit = await auditTransaction({
                intent: auditIntent,
                recipient: toAddress,
                amountUsdc,
                chainId: agentConfig.arc.chainId,
            });

            if (!audit.approved) {
                return {
                    success: false,
                    txHash: '',
                    error: `Audit blocked: ${audit.reason}`,
                };
            }

            console.log(`[WALLET] Sending ${amountUsdc} USDC to ${toAddress}`);

            // Send native USDC on Arc
            const tx = await this.wallet.sendTransaction({
                to: toAddress,
                value: amountWei,
            });

            console.log(`[WALLET] Transaction sent: ${tx.hash}`);

            // Wait for confirmation (Arc has sub-second finality)
            const receipt = await this.waitForFinality(tx.hash);

            if (!receipt || receipt.status !== 1) {
                return {
                    success: false,
                    txHash: tx.hash,
                    error: 'Transaction failed',
                };
            }

            recordSessionSpend(amountUsdc);
            recordSuccessfulPayment({
                recipient: toAddress,
                amountUsdc,
            });
            recordPolicySpend(toAddress, amountUsdc);

            console.log(`[WALLET] Transaction confirmed: ${tx.hash}`);

            return {
                success: true,
                txHash: tx.hash,
            };
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Unknown error';
            console.error(`[WALLET] Payment failed:`, message);
            return {
                success: false,
                txHash: '',
                error: message,
            };
        }
    }

    /**
     * Sign a message (for x402 payment proofs)
     */
    async signMessage(message: string): Promise<string> {
        if (!this.wallet) throw new Error('Wallet not initialized');
        return this.wallet.signMessage(message);
    }

    /**
     * Fast finality wait optimized for Arc
     */
    private async waitForFinality(txHash: string): Promise<ethers.TransactionReceipt | null> {
        try {
            return await this.provider.waitForTransaction(
                txHash,
                1,
                agentConfig.arc.finalityTimeoutMs
            );
        } catch {
            return null;
        }
    }
}

// Singleton instance
export const walletService = new CircleWalletService();
