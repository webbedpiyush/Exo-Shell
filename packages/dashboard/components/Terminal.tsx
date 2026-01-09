'use client';

import { useEffect, useRef } from 'react';
import styles from './Terminal.module.css';

interface TerminalProps {
    lines: string[];
}

export default function TerminalComponent({ lines }: TerminalProps) {
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (containerRef.current) {
            containerRef.current.scrollTop = containerRef.current.scrollHeight;
        }
    }, [lines]);

    const getLineClass = (line: string): string => {
        if (line.includes('[ERR]') || line.includes('Error')) return styles.error;
        if (line.includes('[PAY]') || line.includes('USDC')) return styles.payment;
        if (line.includes('[WS]')) return styles.connection;
        if (line.includes('[JOB]')) return styles.job;
        return '';
    };

    return (
        <div className={styles.terminal} ref={containerRef}>
            {lines.length === 0 ? (
                <div className={styles.empty}>
                    <p>Waiting for execution output...</p>
                    <p className={styles.hint}>Connect an agent to see real-time logs</p>
                </div>
            ) : (
                lines.map((line, i) => (
                    <div key={i} className={`${styles.line} ${getLineClass(line)}`}>
                        <span className={styles.timestamp}>
                            {new Date().toLocaleTimeString()}
                        </span>
                        <span className={styles.content}>{line}</span>
                    </div>
                ))
            )}
        </div>
    );
}
