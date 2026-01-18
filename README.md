# ExoShell

**Decentralized Pay-Per-Execution Compute Grid for AI Agents**

Built for the [Agentic Commerce on Arc Hackathon](https://lablab.ai/event/agentic-commerce-on-arc) 2026.

---

## What is ExoShell?

ExoShell is a decentralized infrastructure where AI agents can pay for ephemeral compute resources on-demand using USDC on the [Arc Network](https://arc.network). 

**The Problem**: AI agents need to run code but:
- Local compute is limited
- Cloud providers require credit cards and KYC
- No native machine-to-machine payment rails exist

**The Solution**: ExoShell enables:
- Agents discover compute providers via HTTP
- Negotiate prices using the x402 protocol
- Pay instantly with USDC on Arc (sub-second finality)
- Execute code in hardened Docker sandboxes
- Receive cryptographically signed receipts

---

## Quick Start

### Prerequisites

- Node.js 20+
- pnpm 9+
- Docker Desktop

### Installation

```bash
# Clone the repo
cd arc-project

# Install dependencies
pnpm install

# Copy environment file
cp .env.example .env
```

### Configuration

Edit `.env` with your API keys:

```env
# Required for agent functionality
GOOGLE_AI_API_KEY=your_gemini_api_key

# Optional for Circle wallet integration
CIRCLE_API_KEY=your_circle_api_key
```

### Running Locally

```bash
# Terminal 1: Start the Provider
pnpm --filter @exoshell/provider dev

# Terminal 2: Start the Dashboard
pnpm --filter @exoshell/dashboard dev

# Terminal 3: Run the Agent demo
pnpm --filter @exoshell/agent demo
```
---

## Implemented Features by Package

### Agent (`packages/agent`)
- Gemini tool-calling with remote execution
- Policy engine: per-tx limits, daily caps, velocity limits, allowlist
- Circuit breaker with persisted state
- Session key demo with spend/tx limits
- x402 client with pay → deliver timing log
- Wallet adapter abstraction (EOA + SCA stub)
- Demo flows: interactive CLI and timing showcase

### Provider (`packages/provider`)
- HTTP API: `/health`, `/info`, `/execute`
- WebSocket streaming for job and audit events
- Gemini semantic firewall for malicious code
- x402 verification with nonce + expiry checks
- Hardened Docker sandbox execution
- Emergency stop controls (`/control/pause`, `/control/resume`)

### Dashboard (`packages/dashboard`)
- Live execution output terminal
- Provider status, wallet, and transaction log
- Risk & policy stats (daily spend, last recipient, violations)
- Circuit breaker + execution status display
- Emergency Stop / Resume controls

---

## Security Features

### Docker Hardening
```typescript
{
  PidsLimit: 100,              // Fork bomb protection
  CapDrop: ['ALL'],            // Drop all capabilities
  ReadonlyRootfs: true,        // Immutable filesystem
  NetworkMode: 'none',         // Complete network isolation
  SecurityOpt: ['no-new-privileges:true']
}
```

### Gemini Semantic Firewall
- Analyzes code for malicious intent before billing
- Detects: fork bombs, crypto miners, reverse shells, network scanning
- Blocks dangerous payloads with 403 before payment

---

## Tech Stack

| Component | Technology |
|-----------|------------|
| Settlement | [Arc Network](https://arc.network) (Malachite BFT) |
| Payment Protocol | x402 |
| AI Reasoning | [Gemini 1.5 Pro](https://ai.google.dev) |
| Wallets | Circle Developer-Controlled |
| Execution | Docker (hardened) |
| Dashboard | Next.js 14 |

---

## License

MIT

---

## Hackathon Submission

**Track**: Best Gateway-Based Micropayments Integration

**Team**: Piyush

**Links**:
- [Arc Network](https://arc.network)
- [Circle](https://circle.com)
- [Google AI](https://ai.google.dev)
