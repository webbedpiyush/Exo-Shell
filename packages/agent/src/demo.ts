/**
 * Demo Script
 * Interactive CLI for testing the ExoShell agent
 */

import * as readline from 'readline';
import { agent } from './agent.js';

async function main() {
    // Initialize agent (will create new wallet if no key provided)
    const privateKey = process.env.AGENT_PRIVATE_KEY;
    await agent.initialize(privateKey);

    // Create readline interface
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
    });

    console.log('');
    console.log('╔═══════════════════════════════════════════════════════════╗');
    console.log('║           💬 ExoShell Agent Interactive Mode              ║');
    console.log('╠═══════════════════════════════════════════════════════════╣');
    console.log('║  Try these commands:                                      ║');
    console.log('║  • "What is my wallet balance?"                           ║');
    console.log('║  • "Run Python code to calculate fibonacci(10)"          ║');
    console.log('║  • "Execute: print(2+2) in python"                       ║');
    console.log('║  • Type "exit" to quit                                   ║');
    console.log('╚═══════════════════════════════════════════════════════════╝');
    console.log('');

    const prompt = () => {
        rl.question('🤖 > ', async (input) => {
            const trimmed = input.trim();

            if (!trimmed) {
                prompt();
                return;
            }

            if (trimmed.toLowerCase() === 'exit' || trimmed.toLowerCase() === 'quit') {
                console.log('Goodbye!');
                rl.close();
                process.exit(0);
            }

            try {
                const response = await agent.processCommand(trimmed);
                console.log('');
                console.log(response);
                console.log('');
            } catch (error) {
                console.error('Error:', error);
            }

            prompt();
        });
    };

    prompt();
}

main().catch(console.error);
