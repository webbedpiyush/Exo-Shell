import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
    title: 'ExoShell Dashboard',
    description: 'Decentralized Pay-Per-Execution Compute Grid',
};

export default function RootLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <html lang="en">
            <body>{children}</body>
        </html>
    );
}
