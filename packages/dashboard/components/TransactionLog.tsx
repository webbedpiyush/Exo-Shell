'use client';

import styles from './TransactionLog.module.css';

export interface Transaction {
    id: string;
    txHash: string;
    amount: string;
    status: 'pending' | 'confirmed' | 'failed';
    timestamp: number;
}

interface TransactionLogProps {
    transactions: Transaction[];
}

export default function TransactionLog({ transactions }: TransactionLogProps) {
    const explorerUrl = process.env.NEXT_PUBLIC_ARC_EXPLORER_URL || 'https://testnet.arcscan.app';

    if (transactions.length === 0) {
        return (
            <div className={styles.empty}>
                <p>No transactions yet</p>
                <p className={styles.hint}>Payments will appear here</p>
            </div>
        );
    }

    return (
        <div className={styles.list}>
            {transactions.map((tx) => (
                <div key={tx.id} className={styles.transaction}>
                    <div className={styles.info}>
                        <span className={styles.amount}>{tx.amount} USDC</span>
                        <span className={`${styles.status} ${styles[tx.status]}`}>
                            {tx.status}
                        </span>
                    </div>
                    <div className={styles.details}>
                        <span className={styles.hash}>
                            {tx.txHash.slice(0, 8)}...{tx.txHash.slice(-6)}
                        </span>
                        <a
                            href={`${explorerUrl}/tx/${tx.txHash}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.link}
                        >
                            View
                        </a>
                    </div>
                </div>
            ))}
        </div>
    );
}
