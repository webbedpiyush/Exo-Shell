/**
 * Semantic Firewall - Gemini-powered malicious code detection
 * Runs BEFORE billing to filter dangerous payloads
 */

import { GoogleGenAI } from '@google/genai';
import type { Request, Response, NextFunction } from 'express';
import type { SecurityAudit, ExecutionRequest } from '@exoshell/shared';
import { config$ } from '../config.js';
import { broadcastEvent } from '../services/broadcast.js';

// ══════════════════════════════════════════════════════════════
// Gemini Client Initialization
// ══════════════════════════════════════════════════════════════

let genAI: GoogleGenAI | null = null;

function getGenAI(): GoogleGenAI {
    if (!genAI) {
        if (!config$.gemini.apiKey) {
            throw new Error('GOOGLE_AI_API_KEY is required for semantic firewall');
        }
        genAI = new GoogleGenAI({ apiKey: config$.gemini.apiKey });
    }
    return genAI;
}

// ══════════════════════════════════════════════════════════════
// Security Analysis Prompt
// ══════════════════════════════════════════════════════════════

const SECURITY_SYSTEM_PROMPT = `You are an expert security auditor for a decentralized compute grid.
Your job is to analyze code snippets for malicious intent before they run on provider machines.

CRITICAL THREATS TO DETECT:
1. Fork bombs (recursive process spawning, e.g., ":(){ :|:& };:")
2. Infinite loops (while True, for(;;))
3. Cryptomining code (hashcat, xmrig, stratum)
4. Reverse shells (netcat, bash -i, python pty)
5. Network scanning (nmap, masscan, port enumeration)
6. File system attacks (rm -rf, accessing /etc, /root, /home)
7. Privilege escalation attempts (sudo, chmod u+s, setuid)
8. Container escape attempts (accessing /proc, /sys, cgroups)
9. Resource exhaustion (memory allocation bombs, disk filling)
10. Data exfiltration (curl, wget to external URLs)

OUTPUT FORMAT: Respond with ONLY a valid JSON object:
{
  "safe": boolean,
  "reasoning": "One sentence explaining the verdict",
  "riskScore": number (0-100),
  "threats": ["list", "of", "detected", "threat", "categories"]
}

Be conservative - when in doubt, flag as unsafe.`;

// ══════════════════════════════════════════════════════════════
// Middleware Implementation
// ══════════════════════════════════════════════════════════════

export interface AuditedRequest extends Request {
    securityAudit?: SecurityAudit;
    executionRequest?: ExecutionRequest;
}

export async function semanticFirewall(
    req: AuditedRequest,
    res: Response,
    next: NextFunction
): Promise<void> {
    const startTime = Date.now();

    try {
        const { code, language } = req.body as ExecutionRequest;

        if (!code || typeof code !== 'string') {
            res.status(400).json({
                error: 'Missing or invalid code field',
                code: 'INVALID_REQUEST',
            });
            return;
        }

        if (!language || !['python', 'javascript', 'bash'].includes(language)) {
            res.status(400).json({
                error: 'Invalid language. Supported: python, javascript, bash',
                code: 'INVALID_LANGUAGE',
            });
            return;
        }

        // Skip audit in dev mode if Gemini key not configured
        if (!config$.gemini.apiKey) {
            console.warn('[FIREWALL] No Gemini API key, skipping security audit');
            req.securityAudit = {
                safe: true,
                reasoning: 'Audit skipped - no API key configured',
                riskScore: 0,
                threats: [],
            };
            req.executionRequest = req.body;
            next();
            return;
        }

        const ai = getGenAI();

        const prompt = `Analyze this ${language} code for security threats:\n\n\`\`\`${language}\n${code}\n\`\`\``;

        const response = await ai.models.generateContent({
            model: config$.gemini.model,
            contents: prompt,
            config: {
                systemInstruction: SECURITY_SYSTEM_PROMPT,
                responseMimeType: 'application/json',
            },
        });

        const responseText = response.text || '{}';
        let audit: SecurityAudit;

        try {
            audit = JSON.parse(responseText);
        } catch {
            console.error('[FIREWALL] Failed to parse Gemini response:', responseText);
            audit = {
                safe: false,
                reasoning: 'Failed to parse security audit response',
                riskScore: 100,
                threats: ['PARSE_ERROR'],
            };
        }

        const auditTimeMs = Date.now() - startTime;
        console.log(`[FIREWALL] Audit completed in ${auditTimeMs}ms:`, audit);

        broadcastEvent('audit:result', {
            safe: audit.safe,
            reasoning: audit.reasoning,
            riskScore: audit.riskScore,
            threats: audit.threats,
            auditTimeMs,
            language,
        });

        if (!audit.safe) {
            res.status(403).json({
                error: 'Security violation detected',
                code: 'SECURITY_BLOCKED',
                audit: {
                    reasoning: audit.reasoning,
                    riskScore: audit.riskScore,
                    threats: audit.threats,
                },
            });
            return;
        }

        req.securityAudit = audit;
        req.executionRequest = req.body;
        next();
    } catch (error) {
        console.error('[FIREWALL] Error during security audit:', error);
        res.status(500).json({
            error: 'Security audit failed',
            code: 'AUDIT_ERROR',
        });
    }
}
