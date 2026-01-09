'use client';

import { useState, useEffect, useRef } from 'react';
import { Terminal, Wallet, Activity, Shield, ExternalLink, Cpu } from 'lucide-react';
import styles from './page.module.css';
import TerminalComponent from '@/components/Terminal';
import TransactionLog, { type Transaction } from '@/components/TransactionLog';
import WalletStatus from '@/components/WalletStatus';

interface WebSocketMessage {
    event: string;
    data: Record<string, unknown>;
    timestamp: number;
}

interface ProviderInfo {
    status: string;
    version: string;
    provider: {
        address: string;
        priceUsdc: string;
        reputation: number;
        balance: string;
        languages: string[];
    };
}

export default function Dashboard() {
    const [connected, setConnected] = useState(false);
    const [transactions, setTransactions] = useState<Transaction[]>([]);
    const [terminalOutput, setTerminalOutput] = useState<string[]>([]);
    const [providerInfo, setProviderInfo] = useState<ProviderInfo | null>(null);
    const wsRef = useRef<WebSocket | null>(null);

    // Connect to WebSocket
    useEffect(() => {
        const wsUrl = process.env.NEXT_PUBLIC_PROVIDER_WS_URL || 'ws://localhost:3001/ws';

        const connect = () => {
            const ws = new WebSocket(wsUrl);

            ws.onopen = () => {
                setConnected(true);
                addTerminalLine('[WS] Connected to provider');
            };

            ws.onclose = () => {
                setConnected(false);
                addTerminalLine('[WS] Disconnected');
                setTimeout(connect, 3000);
            };

            ws.onmessage = (event) => {
                const message: WebSocketMessage = JSON.parse(event.data);
                handleWebSocketMessage(message);
            };

            wsRef.current = ws;
        };

        connect();
        fetchProviderInfo();

        return () => {
            wsRef.current?.close();
        };
    }, []);

    const addTerminalLine = (line: string) => {
        setTerminalOutput(prev => [...prev.slice(-100), line]);
    };

    const handleWebSocketMessage = (message: WebSocketMessage) => {
        const { event, data } = message;

        switch (event) {
            case 'job:start':
                addTerminalLine(`[JOB] Starting: ${data.jobId}`);
                addTerminalLine(`[JOB] Language: ${data.language}`);
                if (data.paymentTxHash) {
                    addTerminalLine(`[PAY] Tx: ${data.paymentTxHash}`);
                    const newTx: Transaction = {
                        id: data.paymentTxHash as string,
                        txHash: data.paymentTxHash as string,
                        amount: providerInfo?.provider.priceUsdc || '0.01',
                        status: 'confirmed',
                        timestamp: Date.now()
                    };
                    setTransactions(prev => [newTx, ...prev]);
                }
                break;

            case 'job:complete':
                addTerminalLine(`[JOB] Completed: ${data.jobId}`);
                addTerminalLine(`[JOB] Time: ${data.executionTimeMs}ms`);
                break;

            case 'job:error':
                addTerminalLine(`[ERR] ${data.error}`);
                break;
        }
    };

    const fetchProviderInfo = async () => {
        try {
            const url = process.env.NEXT_PUBLIC_PROVIDER_URL || 'http://localhost:3001';
            const res = await fetch(`${url}/health`);
            const data = await res.json();
            setProviderInfo(data);
        } catch {
            console.log('Provider not available');
        }
    };

    return (
        <main className={styles.main}>
            {/* Header */}
            <header className={styles.header}>
                <div className={styles.logo}>
                    <Cpu size={28} />
                    <h1>ExoShell</h1>
                    <span className={styles.tagline}>Decentralized Compute Grid</span>
                </div>
                <div className={styles.status}>
                    <span className={`${styles.indicator} ${connected ? styles.online : styles.offline}`} />
                    {connected ? 'Connected' : 'Disconnected'}
                </div>
            </header>

            {/* Main Grid */}
            <div className={styles.grid}>
                {/* Terminal Section */}
                <section className={styles.terminal}>
                    <div className={styles.sectionHeader}>
                        <Terminal size={18} />
                        <h2>Execution Output</h2>
                    </div>
                    <div className={styles.terminalContent}>
                        <TerminalComponent lines={terminalOutput} />
                    </div>
                </section>

                {/* Right Panel */}
                <aside className={styles.sidebar}>
                    {/* Provider Info */}
                    <section className={styles.card}>
                        <div className={styles.sectionHeader}>
                            <Shield size={18} />
                            <h2>Provider</h2>
                        </div>
                        {providerInfo ? (
                            <div className={styles.providerInfo}>
                                <div className={styles.stat}>
                                    <span className={styles.label}>Status</span>
                                    <span className={`${styles.value} ${styles.status}`}>
                                        {providerInfo.status}
                                    </span>
                                </div>
                                <div className={styles.stat}>
                                    <span className={styles.label}>Price</span>
                                    <span className={styles.value}>
                                        {providerInfo.provider.priceUsdc} USDC
                                    </span>
                                </div>
                                <div className={styles.stat}>
                                    <span className={styles.label}>Reputation</span>
                                    <span className={styles.value}>
                                        {providerInfo.provider.reputation}/100
                                    </span>
                                </div>
                                <div className={styles.stat}>
                                    <span className={styles.label}>Languages</span>
                                    <span className={styles.tags}>
                                        {providerInfo.provider.languages.map(l => (
                                            <span key={l} className={styles.tag}>{l}</span>
                                        ))}
                                    </span>
                                </div>
                            </div>
                        ) : (
                            <p className={styles.muted}>Loading...</p>
                        )}
                    </section>

                    {/* Wallet */}
                    <section className={styles.card}>
                        <div className={styles.sectionHeader}>
                            <Wallet size={18} />
                            <h2>Wallet</h2>
                        </div>
                        <WalletStatus
                            address={providerInfo?.provider.address}
                            balance={providerInfo?.provider.balance}
                        />
                    </section>

                    {/* Transactions */}
                    <section className={styles.card}>
                        <div className={styles.sectionHeader}>
                            <Activity size={18} />
                            <h2>Transactions</h2>
                            <a
                                href="https://testnet.arcscan.app"
                                target="_blank"
                                rel="noopener noreferrer"
                                className={styles.externalLink}
                            >
                                <ExternalLink size={14} />
                            </a>
                        </div>
                        <TransactionLog transactions={transactions} />
                    </section>
                </aside>
            </div>

            {/* Footer */}
            <footer className={styles.footer}>
                <p>Built for Agentic Commerce on Arc Hackathon 2026</p>
                <div className={styles.links}>
                    <a href="https://arc.network" target="_blank" rel="noopener noreferrer">Arc Network</a>
                    <a href="https://circle.com" target="_blank" rel="noopener noreferrer">Circle</a>
                    <a href="https://ai.google.dev" target="_blank" rel="noopener noreferrer">Gemini</a>
                </div>
            </footer>
        </main>
    );
}
