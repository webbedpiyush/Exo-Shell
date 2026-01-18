/**
 * Demo Flow Script
 * Pay → Execute → Result timing for Arc finality showcase.
 */

import { walletService } from './services/walletAdapter.js';
import { x402Client } from './services/x402Client.js';

async function main() {
    const privateKey = process.env.AGENT_PRIVATE_KEY;
    await walletService.initialize(privateKey);

    const providerHealthy = await x402Client.checkHealth();
    console.log(`[DEMO] Provider: ${providerHealthy ? 'Online' : 'Offline'}`);

    const start = Date.now();
    const result = await x402Client.execute({
        language: 'python',
        code: 'print(2+2)',
    });
    const elapsedMs = Date.now() - start;

    console.log(`[DEMO] Total time (payment + execution): ${elapsedMs}ms`);
    console.log(`[DEMO] Result: ${JSON.stringify(result)}`);
}

main().catch((error) => {
    console.error('[DEMO] Failed:', error);
    process.exit(1);
});
