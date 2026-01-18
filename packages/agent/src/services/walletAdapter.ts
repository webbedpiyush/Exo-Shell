/**
 * Wallet Adapter Selector
 * Provides a unified wallet interface for EOA vs SCA.
 */

import type { WalletAdapter, WalletInfo, TransactionResult } from '@exoshell/shared';
import { CircleWalletService } from './circleWallet.js';

class ScaWalletAdapter implements WalletAdapter {
    async initialize(): Promise<void> {
        throw new Error('SCA wallet adapter not implemented yet');
    }

    getAddress(): string {
        throw new Error('SCA wallet adapter not implemented yet');
    }

    async getBalance(): Promise<string> {
        throw new Error('SCA wallet adapter not implemented yet');
    }

    async getInfo(): Promise<WalletInfo> {
        throw new Error('SCA wallet adapter not implemented yet');
    }

    async sendPayment(_to: string, _amountUsdc: string, _intent?: string): Promise<TransactionResult> {
        return {
            success: false,
            txHash: '',
            error: 'SCA wallet adapter not implemented yet',
        };
    }

    async signMessage(_message: string): Promise<string> {
        throw new Error('SCA wallet adapter not implemented yet');
    }
}

function createWalletAdapter(): WalletAdapter {
    const type = (process.env.WALLET_TYPE || 'eoa').toLowerCase();

    if (type === 'sca') {
        return new ScaWalletAdapter();
    }

    return new CircleWalletService();
}

export const walletService = createWalletAdapter();
