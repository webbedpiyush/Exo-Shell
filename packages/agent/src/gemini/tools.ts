/**
 * Gemini Tool Definitions
 * Function declarations for agent capabilities
 */

import { Type } from '@google/genai';

// ══════════════════════════════════════════════════════════════
// Tool Definitions
// ══════════════════════════════════════════════════════════════

export const executeRemoteCodeTool = {
    name: 'execute_remote_code',
    description: `Execute code on a remote ExoShell compute provider. 
Use this when you need to run computationally intensive tasks, 
execute untrusted code in isolation, or run code in a specific environment.
The execution costs USDC and will be paid automatically.`,
    parameters: {
        type: Type.OBJECT,
        properties: {
            code: {
                type: Type.STRING,
                description: 'The code to execute. Must be valid code in the specified language.',
            },
            language: {
                type: Type.STRING,
                enum: ['python', 'javascript', 'bash'],
                description: 'Programming language of the code.',
            },
            reasoning: {
                type: Type.STRING,
                description: 'Brief explanation of why this code needs to be executed remotely.',
            },
        },
        required: ['code', 'language', 'reasoning'],
    },
};

export const checkWalletBalanceTool = {
    name: 'check_wallet_balance',
    description: 'Check the current USDC balance of the agent wallet on Arc Network.',
    parameters: {
        type: Type.OBJECT,
        properties: {},
        required: [],
    },
};

export const getProviderInfoTool = {
    name: 'get_provider_info',
    description: 'Get information about the ExoShell provider including price and supported languages.',
    parameters: {
        type: Type.OBJECT,
        properties: {},
        required: [],
    },
};

export const analyzeComputeCostTool = {
    name: 'analyze_compute_cost',
    description: 'Analyze the cost of executing code before committing to payment.',
    parameters: {
        type: Type.OBJECT,
        properties: {
            code: {
                type: Type.STRING,
                description: 'The code to analyze.',
            },
            language: {
                type: Type.STRING,
                enum: ['python', 'javascript', 'bash'],
                description: 'Programming language of the code.',
            },
        },
        required: ['code', 'language'],
    },
};

// ══════════════════════════════════════════════════════════════
// All Tools Export
// ══════════════════════════════════════════════════════════════

export const agentTools = [
    executeRemoteCodeTool,
    checkWalletBalanceTool,
    getProviderInfoTool,
    analyzeComputeCostTool,
];
