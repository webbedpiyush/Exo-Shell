/**
 * Transaction Auditor (Gemini)
 * Second-brain safety check for payment intent vs payload.
 */

import { GoogleGenAI } from '@google/genai';
import { agentConfig } from '../config.js';

export interface AuditInput {
    intent: string;
    recipient: string;
    amountUsdc: string;
    chainId: number;
}

export interface AuditResult {
    approved: boolean;
    reason: string;
    riskScore: number;
}

let genAI: GoogleGenAI | null = null;

function getGenAI(): GoogleGenAI {
    if (!genAI) {
        genAI = new GoogleGenAI({ apiKey: agentConfig.gemini.apiKey });
    }
    return genAI;
}

const AUDITOR_SYSTEM_PROMPT = `You are a Financial Safety Officer.
Your job is to verify that a proposed payment matches the stated intent and is safe.

Check for:
1) Amount mismatches (e.g., "50 cents" vs "50 USDC")
2) Suspiciously large transfers for the stated intent
3) Ambiguous or missing intent

OUTPUT ONLY JSON:
{
  "approved": boolean,
  "reason": "One sentence justification",
  "riskScore": number
}`;

export async function auditTransaction(input: AuditInput): Promise<AuditResult> {
    if (!agentConfig.gemini.apiKey) {
        return {
            approved: true,
            reason: 'Audit skipped - no Gemini API key configured',
            riskScore: 0,
        };
    }

    try {
        const ai = getGenAI();
        const prompt = `Intent: ${input.intent}
Recipient: ${input.recipient}
Amount: ${input.amountUsdc} USDC
Chain ID: ${input.chainId}`;

        const response = await ai.models.generateContent({
            model: agentConfig.gemini.model,
            contents: prompt,
            config: {
                systemInstruction: AUDITOR_SYSTEM_PROMPT,
                responseMimeType: 'application/json',
            },
        });

        const responseText = response.text || '{}';
        const parsed = JSON.parse(responseText) as AuditResult;

        if (typeof parsed.approved !== 'boolean') {
            throw new Error('Invalid auditor response');
        }

        return {
            approved: parsed.approved,
            reason: parsed.reason || 'No reason provided',
            riskScore: Number.isFinite(parsed.riskScore) ? parsed.riskScore : 50,
        };
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Audit error';
        return {
            approved: false,
            reason: `Audit failed: ${message}`,
            riskScore: 100,
        };
    }
}
