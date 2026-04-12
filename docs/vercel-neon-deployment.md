# Vercel + Neon Deployment

This document describes the intended production shape for Questfire’s hybrid runtime.

## Deployment Topology

Questfire is designed to run as:

- a Vercel-hosted frontend
- Vercel Node API routes under `api/`
- Neon Postgres for durable quest and verification-job state
- Arc for funding and reward settlement
- GenLayer for submission verification

This keeps the product operationally simple while preserving the full Arc + GenLayer workflow.

## Backend Runtime Model

Questfire uses a request-driven control plane rather than an always-on worker for the core product loop.

That means:

- `POST /api/submissions` sends the GenLayer transaction immediately
- `GET /api/submissions/status` performs short reconciliation for pending jobs
- `GET /api/quests` can advance quest activation and pending verification state
- `POST /api/claims/authorize` performs a refresh before issuing an Arc payout authorization

The result is a backend that can progress work during normal user traffic without requiring a permanently running poller for the primary path.

## Required Environment Variables

### Frontend and server

- `VITE_APP_ENV=production`
- `VITE_QUEST_ARENA_RUNTIME=hybrid`
- `VITE_QUESTFIRE_ORCHESTRATOR_URL=/api`
- `VITE_WALLETCONNECT_PROJECT_ID=...`
- `VITE_ARC_RPC_URL=https://rpc.testnet.arc.network`
- `VITE_ARC_CHAIN_ID=5042002`
- `VITE_ARC_USDC_ADDRESS=0x3600000000000000000000000000000000000000`
- `VITE_ARC_USDC_DECIMALS=6`
- `VITE_ARC_EURC_ADDRESS=...`
- `VITE_ARC_EURC_DECIMALS=6`
- `VITE_ARC_ESCROW_ADDRESS=...`
- `VITE_GENLAYER_RPC_URL=...`
- `VITE_GENLAYER_CHAIN=studionet` or `VITE_GENLAYER_CHAIN=testnetBradbury`
- `VITE_GENLAYER_VERIFIER_ADDRESS=...`
- `DATABASE_URL=...`
- `ARC_DEPLOYER_PRIVATE_KEY=...`
- `ARC_OPERATOR_PRIVATE_KEY=...`
- `ARC_PAYOUT_SIGNER_PRIVATE_KEY=...`
- `ARC_PAYOUT_SIGNER_ADDRESS=...`
- `ARC_TREASURY_ADDRESS=...`
- `GENLAYER_PRIVATE_KEY=...`

## Database Behavior

When `DATABASE_URL` is present, the API handlers initialize and use:

- `questfire_published_quests`
- `questfire_verification_jobs`

When `DATABASE_URL` is missing, the app falls back to local JSON files in `runtime-data/`.

That fallback is suitable for local development only. Production deployment should use Neon.

## Deployment Sequence

1. Deploy `QuestRewardsEscrow` and record the Arc escrow address.
2. Deploy `QuestArenaVerifier` and record the GenLayer verifier address.
3. Provision a Neon Postgres database.
4. Set the required Vercel environment variables.
5. Deploy the frontend and API routes to Vercel.
6. Confirm the frontend is pointing at `/api` for the orchestrator surface.

## Operational Checks

After deployment, validate the following:

1. The frontend can connect a wallet on Arc Testnet.
2. A sponsor can approve stablecoins and fund a quest.
3. The quest is visible through `GET /api/quests`.
4. A participant can sign and submit a verification intent.
5. A GenLayer transaction hash is recorded for the submission.
6. The submission progresses to an approved or rejected decision.
7. Approved submissions can retrieve an Arc claim authorization.
8. The reward can be claimed from the escrow contract.

## Notes For Production

- Vercel functions are stateless, so local file persistence must not be relied on in production.
- Public URLs remain the expected evidence format for image and video quests until a storage layer is added.
- The shared backend implementation lives in [`scripts/server/handlers.ts`](/C:/Users/LDC/Documents/Questfire-quests/scripts/server/handlers.ts:1).
- Local development can still use [`scripts/server/orchestrator.ts`](/C:/Users/LDC/Documents/Questfire-quests/scripts/server/orchestrator.ts:1) for the same API surface outside Vercel.

## Recommended Validation Commands

Before shipping a deployment:

```bash
pnpm test
pnpm typecheck:infra
pnpm build
```

## What This Deployment Shape Proves

This production topology demonstrates that Questfire is not only a concept demo. It already maps to a deployable application architecture where:

- funds settle on Arc
- verification happens on GenLayer
- orchestration stays off the client
- product state can be persisted in conventional infrastructure without weakening the protocol split
