# Vercel + Neon Deployment

Questfire can now run without an always-on worker.

Production shape:

- Vercel static frontend
- Vercel Node API functions under `api/`
- Neon Postgres for published quests and verification jobs
- Arc for funding and claims
- GenLayer for verification

## Runtime model

The backend is request-driven:

- `POST /api/submissions` sends the GenLayer transaction immediately
- `GET /api/submissions/status`, `GET /api/quests`, and `POST /api/claims/authorize` run a short reconciliation pass
- any active user can advance pending jobs for everyone
- no background worker is required

## Required Vercel environment variables

Frontend and server:

- `VITE_APP_ENV=production`
- `VITE_QUEST_ARENA_RUNTIME=hybrid`
- `VITE_QUESTFIRE_ORCHESTRATOR_URL=/api`
- `VITE_WALLETCONNECT_PROJECT_ID=...`
- `VITE_ARC_RPC_URL=...`
- `VITE_ARC_CHAIN_ID=5042002`
- `VITE_ARC_USDC_ADDRESS=...`
- `VITE_ARC_USDC_DECIMALS=6`
- `VITE_ARC_EURC_ADDRESS=...`
- `VITE_ARC_EURC_DECIMALS=6`
- `VITE_ARC_ESCROW_ADDRESS=...`
- `VITE_GENLAYER_RPC_URL=...`
- `VITE_GENLAYER_CHAIN=testnetBradbury`
- `VITE_GENLAYER_VERIFIER_ADDRESS=...`
- `DATABASE_URL=...`
- `ARC_DEPLOYER_PRIVATE_KEY=...`
- `ARC_OPERATOR_PRIVATE_KEY=...`
- `ARC_PAYOUT_SIGNER_PRIVATE_KEY=...`
- `ARC_PAYOUT_SIGNER_ADDRESS=...`
- `ARC_TREASURY_ADDRESS=...`
- `GENLAYER_PRIVATE_KEY=...`

## Neon schema

The request handlers create these tables automatically when `DATABASE_URL` is present:

- `questfire_published_quests`
- `questfire_verification_jobs`

If `DATABASE_URL` is missing, the app falls back to the local JSON files in `runtime-data/`.

## Notes

- Keep image and video quests URL-based until you add real storage.
- The Vercel functions are stateless. Do not rely on local file writes in production.
- The shared backend logic lives in `scripts/server/handlers.ts`.
- Local development still works through `scripts/server/orchestrator.ts`.
