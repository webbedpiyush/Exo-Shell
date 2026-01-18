/**
 * ExoShell Agent
 * Autonomous AI agent with Gemini reasoning and x402 payment capabilities
 */

import { GoogleGenAI } from '@google/genai';
import { agentConfig } from './config.js';
import { walletService } from './services/walletAdapter.js';
import { x402Client } from './services/x402Client.js';
import { agentTools } from './gemini/tools.js';
import type { ExecutionRequest } from '@exoshell/shared';

// ══════════════════════════════════════════════════════════════
// Agent Class
// ══════════════════════════════════════════════════════════════

export class ExoShellAgent {
    private genAI: GoogleGenAI | null = null;
    private conversationHistory: Array<{ role: string; parts: Array<{ text: string }> }> = [];

    constructor() { }

    /**
     * Initialize the agent
     */
    async initialize(privateKey?: string): Promise<void> {
        console.log('');
        console.log('╔═══════════════════════════════════════════════════════════╗');
        console.log('║           🤖 ExoShell Agent Initializing                  ║');
        console.log('╚═══════════════════════════════════════════════════════════╝');
        console.log('');

        // Initialize wallet
        await walletService.initialize(privateKey);

        const walletInfo = await walletService.getInfo();
        console.log(`[AGENT] Wallet: ${walletInfo.address}`);
        console.log(`[AGENT] Balance: ${walletInfo.balance} USDC`);

        // Initialize Gemini
        if (agentConfig.gemini.apiKey) {
            this.genAI = new GoogleGenAI({ apiKey: agentConfig.gemini.apiKey });
            console.log(`[AGENT] Gemini: Configured`);
        } else {
            console.warn(`[AGENT] Gemini: Not configured (no API key)`);
        }

        // Check provider health
        const providerHealthy = await x402Client.checkHealth();
        console.log(`[AGENT] Provider: ${providerHealthy ? 'Online' : 'Offline'}`);

        console.log('');
        console.log('[AGENT] Ready to accept commands');
        console.log('');
    }

    /**
     * Process a natural language command
     */
    async processCommand(userInput: string): Promise<string> {
        if (!this.genAI) {
            // Direct execution mode (no Gemini)
            return this.handleDirectCommand(userInput);
        }

        return this.handleGeminiCommand(userInput);
    }

    /**
     * Handle command with Gemini reasoning
     */
    private async handleGeminiCommand(userInput: string): Promise<string> {
        console.log(`[AGENT] Processing: "${userInput}"`);

        // Add user message to history
        this.conversationHistory.push({
            role: 'user',
            parts: [{ text: userInput }],
        });

        try {
            // Call Gemini with function calling
            const response = await this.genAI!.models.generateContent({
                model: agentConfig.gemini.model,
                contents: this.conversationHistory,
                config: {
                    systemInstruction: SYSTEM_PROMPT,
                    tools: [{ functionDeclarations: agentTools }],
                },
            });

            // Check for function calls
            if (response.functionCalls && response.functionCalls.length > 0) {
                const functionCall = response.functionCalls[0];
                console.log(`[AGENT] Function call: ${functionCall.name}`);

                // Execute the function
                const result = await this.executeTool(
                    functionCall.name as string,
                    functionCall.args as Record<string, unknown>
                );

                // Format the result for display
                const formattedResult = this.formatToolResult(functionCall.name as string, result);
                console.log(`[AGENT] Result: ${JSON.stringify(result)}`);

                // Add function result to conversation
                this.conversationHistory.push({
                    role: 'model',
                    parts: [{ text: `Function ${functionCall.name} returned: ${JSON.stringify(result)}` }],
                });

                // Try to get final response from Gemini, but use formatted result as fallback
                try {
                    const finalResponse = await this.genAI!.models.generateContent({
                        model: agentConfig.gemini.model,
                        contents: this.conversationHistory,
                        config: {
                            systemInstruction: SYSTEM_PROMPT,
                        },
                    });

                    const text = finalResponse.text;
                    if (text && text.length > 0) {
                        this.conversationHistory.push({
                            role: 'model',
                            parts: [{ text }],
                        });
                        return text;
                    }
                } catch {
                    // Fall through to formatted result
                }

                return formattedResult;
            }

            // No function call, just return text
            const text = response.text || 'I could not process that request.';

            this.conversationHistory.push({
                role: 'model',
                parts: [{ text }],
            });

            return text;
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Unknown error';
            console.error(`[AGENT] Error:`, message);
            return `Error: ${message}`;
        }
    }

    /**
     * Format tool result for human-readable output
     */
    private formatToolResult(toolName: string, result: unknown): string {
        if (toolName === 'check_wallet_balance') {
            const info = result as { address: string; balance: string };
            return `💰 Wallet Balance\n   Address: ${info.address}\n   Balance: ${info.balance} USDC`;
        }
        if (toolName === 'get_provider_info') {
            const info = result as { priceUsdc: string; reputation: number; languages: string[] };
            return `🖥️ Provider Info\n   Price: ${info.priceUsdc} USDC\n   Reputation: ${info.reputation}/100\n   Languages: ${info.languages?.join(', ')}`;
        }
        if (toolName === 'execute_remote_code') {
            const res = result as { success: boolean; result?: { stdout: string; stderr: string }; error?: string };
            if (res.success && res.result) {
                return `✅ Execution Complete\n${res.result.stdout}${res.result.stderr ? '\nErrors:\n' + res.result.stderr : ''}`;
            }
            return `❌ Execution Failed: ${res.error}`;
        }
        return JSON.stringify(result, null, 2);
    }

    /**
     * Execute a tool based on function call
     */
    private async executeTool(
        name: string,
        args: Record<string, unknown>
    ): Promise<unknown> {
        switch (name) {
            case 'execute_remote_code':
                return this.executeRemoteCode(args);

            case 'check_wallet_balance':
                return walletService.getInfo();

            case 'get_provider_info':
                return x402Client.getProviderInfo();

            case 'analyze_compute_cost':
                // Just return provider info for now
                const info = await x402Client.getProviderInfo();
                return {
                    estimatedCostUsdc: (info as { priceUsdc: string }).priceUsdc,
                    provider: info,
                };

            default:
                return { error: `Unknown tool: ${name}` };
        }
    }

    /**
     * Execute code on remote provider
     */
    private async executeRemoteCode(args: Record<string, unknown>): Promise<unknown> {
        const request: ExecutionRequest = {
            code: args.code as string,
            language: args.language as 'python' | 'javascript' | 'bash',
        };

        console.log(`[AGENT] Executing ${request.language} code remotely...`);

        const result = await x402Client.execute(request);

        if (result.success) {
            console.log(`[AGENT] Execution successful!`);
            if (result.paymentTxHash) {
                console.log(`[AGENT] Paid: ${result.amountPaidUsdc} USDC`);
                console.log(`[AGENT] Tx: ${agentConfig.arc.explorerUrl}/tx/${result.paymentTxHash}`);
            }
        } else {
            console.log(`[AGENT] Execution failed: ${result.error}`);
        }

        return result;
    }

    /**
     * Direct command handling (without Gemini)
     */
    private async handleDirectCommand(userInput: string): Promise<string> {
        const lower = userInput.toLowerCase().trim();

        if (lower === 'balance' || lower === 'wallet') {
            const info = await walletService.getInfo();
            return `Wallet: ${info.address}\nBalance: ${info.balance} USDC`;
        }

        if (lower === 'info' || lower === 'provider') {
            const info = await x402Client.getProviderInfo();
            return JSON.stringify(info, null, 2);
        }

        if (lower.startsWith('run ') || lower.startsWith('execute ')) {
            // Simple code execution: "run python print('hello')"
            const parts = userInput.split(' ');
            const language = parts[1] as 'python' | 'javascript' | 'bash';
            const code = parts.slice(2).join(' ');

            if (!['python', 'javascript', 'bash'].includes(language)) {
                return 'Unsupported language. Use: python, javascript, or bash';
            }

            const result = await x402Client.execute({ code, language });
            if (result.success && result.result) {
                return `Output:\n${result.result.stdout}\n${result.result.stderr}`;
            }
            return `Error: ${result.error}`;
        }

        return 'Commands: balance, info, run <language> <code>';
    }
}

// ══════════════════════════════════════════════════════════════
// System Prompt
// ══════════════════════════════════════════════════════════════

const SYSTEM_PROMPT = `You are an autonomous AI agent called ExoShell Agent.
You have access to a decentralized compute grid where you can execute code remotely.

Your capabilities:
1. Execute Python, JavaScript, or Bash code on remote providers
2. Check your wallet balance (USDC on Arc Network)
3. Get information about compute providers

IMPORTANT:
- Remote execution costs USDC - always check if the cost is justified
- Use remote execution for: heavy computation, testing code, running in isolated environments
- DO NOT use remote execution for: simple calculations you can do yourself, reading files locally

When asked to run code, use the execute_remote_code tool.
When asked about your balance, use check_wallet_balance.
When asked about providers, use get_provider_info.

Be concise and helpful. Always explain what you're doing.`;

// ══════════════════════════════════════════════════════════════
// Singleton Export
// ══════════════════════════════════════════════════════════════

export const agent = new ExoShellAgent();
