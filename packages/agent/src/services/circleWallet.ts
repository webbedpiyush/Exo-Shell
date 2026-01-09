/**
 * Circle Wallet Service
 * Abstraction for Circle Developer-Controlled Wallets
 * 
 * Note: In production, use @circle-fin/developer-controlled-wallets SDK
 * For hackathon demo, we use ethers.js with a local wallet
 */

import { ethers } from 'ethers';
import { ARC_TESTNET } from '@exoshell/shared';
import { agentConfig } from '../config.js';

// ══════════════════════════════════════════════════════════════
// Types
// ══════════════════════════════════════════════════════════════

export interface WalletInfo {
    address: string;
    balance: string;
}

export interface TransactionResult {
    success: boolean;
    txHash: string;
    error?: string;
}

// ══════════════════════════════════════════════════════════════
// Wallet Service Class
// ══════════════════════════════════════════════════════════════

export class CircleWalletService {
    private provider: ethers.JsonRpcProvider;
    private wallet: ethers.Wallet | ethers.HDNodeWallet | null = null;

    constructor() {
        this.provider = new ethers.JsonRpcProvider(agentConfig.arc.rpcUrl, {
            chainId: agentConfig.arc.chainId,
            name: 'arc-testnet',
        });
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
    async sendPayment(to: string, amountUsdc: string): Promise<TransactionResult> {
        if (!this.wallet) throw new Error('Wallet not initialized');

        try {
            // Validate and checksum the address to prevent ENS lookup
            const toAddress = ethers.getAddress(to);

            // Convert USDC amount to wei (6 decimals)
            const amountWei = ethers.parseUnits(amountUsdc, 6);

            console.log(`[WALLET] Sending ${amountUsdc} USDC to ${toAddress}`);

            // Send native USDC on Arc
            const tx = await this.wallet.sendTransaction({
                to: toAddress,
                value: amountWei,
            });

            console.log(`[WALLET] Transaction sent: ${tx.hash}`);

            // Wait for confirmation (Arc has <1s finality)
            const receipt = await tx.wait();

            if (!receipt || receipt.status !== 1) {
                return {
                    success: false,
                    txHash: tx.hash,
                    error: 'Transaction failed',
                };
            }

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
}

// Singleton instance
export const walletService = new CircleWalletService();
