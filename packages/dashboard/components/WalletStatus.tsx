'use client';

import { useState } from 'react';
import { Copy, Check } from 'lucide-react';
import styles from './WalletStatus.module.css';

export default function WalletStatus({ address, balance }: { address?: string; balance?: string }) {
    const [copied, setCopied] = useState(false);

    // Use props or fallback to placeholder
    const walletAddress = address || '0x...';
    const walletBalance = balance || '0.00';

    const copyAddress = () => {
        navigator.clipboard.writeText(walletAddress);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    return (
        <div className={styles.wallet}>
            <div className={styles.balance}>
                <span className={styles.amount}>{walletBalance}</span>
                <span className={styles.currency}>USDC</span>
            </div>

            <div className={styles.address}>
                <span className={styles.addressText}>
                    {walletAddress.slice(0, 10)}...{walletAddress.slice(-8)}
                </span>
                <button onClick={copyAddress} className={styles.copyBtn}>
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                </button>
            </div>

            <a
                href="https://faucet.circle.com"
                target="_blank"
                rel="noopener noreferrer"
                className={styles.faucetLink}
            >
                Get testnet USDC →
            </a>
        </div>
    );
}
