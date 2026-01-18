/**
 * Wallet Adapter Interfaces
 * Abstraction for EOA vs Smart Contract Account implementations.
 */

export interface WalletInfo {
    address: string;
    balance: string;
}

export interface TransactionResult {
    success: boolean;
    txHash: string;
    error?: string;
}

export interface WalletAdapter {
    initialize(privateKey?: string): Promise<void>;
    getAddress(): string;
    getBalance(): Promise<string>;
    getInfo(): Promise<WalletInfo>;
    sendPayment(to: string, amountUsdc: string, intent?: string): Promise<TransactionResult>;
    signMessage(message: string): Promise<string>;
}
