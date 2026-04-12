# Questfire Protocol Architecture

Questfire is a hybrid application:

- Arc is the settlement and application chain.
- GenLayer is the verification and intelligence layer.
- The web app orchestrates both and presents one quest workflow to users.

## Responsibility Split

### Arc

Arc owns:

- wallet connectivity
- campaign funding
- escrowed reward balances
- platform fee collection
- participant reward claims
- final user-visible settlement state

This matches Arc's documented role as a public EVM-compatible network with deterministic finality, stablecoin-native fees, and USDC as the native gas token. Sources:

- [Welcome to Arc](https://docs.arc.network/arc/concepts/welcome-to-arc)
- [Gas and Fees](https://docs.arc.network/arc/references/gas-and-fees)
- [Connect to Arc](https://docs.arc.network/arc/references/connect-to-arc)

### GenLayer

GenLayer owns:

- submission verification rules
- non-deterministic evaluation using web access and LLM reasoning
- validator-backed consensus over acceptance or rejection
- final verification receipts used to authorize payout claims

This follows GenLayer's Intelligent Contract model, where non-deterministic calls happen inside nondeterministic blocks and consensus is achieved through the Equivalence Principle and Optimistic Democracy. Sources:

- [Introduction to Intelligent Contracts](https://docs.genlayer.com/developers/intelligent-contracts/introduction)
- [Architecture Overview of DApps Using GenLayer](https://docs.genlayer.com/developers/decentralized-applications/architecture-overview)
- [Non-determinism](https://docs.genlayer.com/developers/intelligent-contracts/features/non-determinism)
- [The Equivalence Principle](https://docs.genlayer.com/developers/intelligent-contracts/equivalence-principle)
- [Writing to Intelligent Contracts](https://docs.genlayer.com/developers/decentralized-applications/writing-data)

## Repository Layout

- [src/lib/quest-arena.ts](/C:/Users/LDC/Documents/Questfire-quests/src/lib/quest-arena.ts:1): core quest domain model, evidence normalization, and deterministic accounting
- [src/contexts/QuestArenaContext.tsx](/C:/Users/LDC/Documents/Questfire-quests/src/contexts/QuestArenaContext.tsx:1): UI-facing state provider
- [src/lib/protocol/types.ts](/C:/Users/LDC/Documents/Questfire-quests/src/lib/protocol/types.ts:1): Arc and GenLayer adapter contracts
- [src/lib/protocol/runtime.ts](/C:/Users/LDC/Documents/Questfire-quests/src/lib/protocol/runtime.ts:1): runtime selector between local and hybrid modes
- [src/lib/protocol/arc-settlement.ts](/C:/Users/LDC/Documents/Questfire-quests/src/lib/protocol/arc-settlement.ts:1): Arc funding and claim adapter boundary
- [src/lib/protocol/genlayer-verification.ts](/C:/Users/LDC/Documents/Questfire-quests/src/lib/protocol/genlayer-verification.ts:1): GenLayer verification adapter boundary
- [src/lib/protocol/orchestrator.ts](/C:/Users/LDC/Documents/Questfire-quests/src/lib/protocol/orchestrator.ts:1): shared Questfire orchestrator request and sync contracts
- [contracts/arc/QuestRewardsEscrow.sol](/C:/Users/LDC/Documents/Questfire-quests/contracts/arc/QuestRewardsEscrow.sol:1): Arc escrow and claim-approval contract scaffold
- [contracts/genlayer/QuestArenaVerifier.py](/C:/Users/LDC/Documents/Questfire-quests/contracts/genlayer/QuestArenaVerifier.py:1): GenLayer intelligent contract scaffold
- [scripts/server/orchestrator.ts](/C:/Users/LDC/Documents/Questfire-quests/scripts/server/orchestrator.ts:1): local HTTP control plane for GenLayer writes, status sync, and Arc claim authorization
- [scripts/worker/reconcile.ts](/C:/Users/LDC/Documents/Questfire-quests/scripts/worker/reconcile.ts:1): optional polling utility retained from the earlier worker-based reconciliation model

## Runtime Modes

### Local

Used now for product development:

- funding is simulated through the Arc adapter
- verification is simulated through the GenLayer adapter
- the UI keeps working without backend dependencies

### Hybrid

Target submission mode:

1. client funds a campaign on Arc
2. app stores the Arc campaign reference
3. participant submits structured evidence
4. app writes the verification request to GenLayer
5. app waits for an accepted or finalized verification receipt
6. if approved, orchestrator signs an Arc claim authorization
7. participant claims from Arc escrow
8. app records both verification and payout receipts

## Live Hybrid Flow

The current hybrid path is split into two required execution zones plus one optional utility:

### Browser

- uses the connected wallet to approve Arc stablecoins and call `fundCampaign`
- switches the wallet onto Arc Testnet if required
- signs a typed submission intent that includes canonical `submission_payload_json`
- submits quest registration and verification requests to the local orchestrator service
- polls orchestrator job snapshots and updates local UI state without changing the current screens
- claims approved rewards from Arc escrow after receiving an orchestrator-signed authorization

### Orchestrator

- exposes `POST /quests/register` to write quest specs into the GenLayer verifier
- exposes `POST /submissions` to submit verification jobs to GenLayer and persist a local job record
- exposes `GET /submissions/status` so the browser can reconcile pending submissions
- exposes `POST /claims/authorize` so approved participants can claim from Arc escrow
- exposes `POST /claims/complete` so the browser can persist a successful Arc claim
- keeps private keys off the frontend

### Optional Poller

- [scripts/worker/reconcile.ts](/C:/Users/LDC/Documents/Questfire-quests/scripts/worker/reconcile.ts:1) still exists for polling-based reconciliation experiments
- the current browser + orchestrator claim flow does not require this worker to operate

## Evidence Model

Questfire currently supports four quest evidence types:

- `text`
- `url`
- `image`
- `video`

Submission evidence is normalized into one canonical JSON payload before signing, storage, and verification:

```json
{
  "type": "url",
  "url": "https://example.com/post",
  "text": ""
}
```

Notes:

- text quests submit text directly
- url quests submit a public URL
- image and video quests submit public media URLs
- raw local file uploads are intentionally not part of the current hybrid MVP because GenLayer needs retrievable evidence, not browser-only file handles

## Operations

### Required environment

- `VITE_QUEST_ARENA_RUNTIME=hybrid`
- `VITE_QUESTFIRE_ORCHESTRATOR_URL=http://localhost:8787`
- `VITE_ARC_RPC_URL=https://rpc.testnet.arc.network`
- `VITE_ARC_CHAIN_ID=5042002`
- `VITE_ARC_USDC_ADDRESS=0x3600000000000000000000000000000000000000`
- `VITE_ARC_USDC_DECIMALS=6`
- `VITE_ARC_ESCROW_ADDRESS=<deployed escrow>`
- `VITE_GENLAYER_RPC_URL=<genlayer rpc>`
- `VITE_GENLAYER_VERIFIER_ADDRESS=<deployed verifier>`
- `ARC_DEPLOYER_PRIVATE_KEY=<arc deployer>`
- `ARC_OPERATOR_PRIVATE_KEY=<arc payout operator>`
- `ARC_TREASURY_ADDRESS=<platform treasury>`
- `GENLAYER_PRIVATE_KEY=<genlayer operator>`

Arc's official docs list Arc Testnet at RPC `https://rpc.testnet.arc.network`, chain ID `5042002`, and USDC as the native currency. They also publish `0x3600000000000000000000000000000000000000` as Arc Testnet's optional ERC-20 USDC interface.

### Deployment sequence

1. `pnpm arc:deploy:escrow`
2. `pnpm genlayer:deploy:verifier`
3. `pnpm orchestrator:serve`
4. `pnpm dev`

### Submission lifecycle

1. Sponsor funds a quest from the browser on Arc.
2. Frontend calls `POST /quests/register` so the verifier has the quest spec.
3. Participant submits structured evidence.
4. Frontend calls `POST /submissions`.
5. Orchestrator writes `verify_submission` on GenLayer and stores a job record.
6. Orchestrator checks finality and reads the GenLayer decision when the UI syncs status or requests claim authorization.
7. If approved, orchestrator signs an Arc claim authorization for that submission and recipient.
8. Participant claims from Arc escrow in the browser.
9. Frontend polling updates the visible submission state from the orchestrator snapshot endpoint.

## Infra Standards Applied

- runtime config is explicit through environment variables in `.env.example`
- Arc and GenLayer responsibilities are separated through typed adapters
- chain config is centralized in one Arc network module
- contract artifacts live beside the app, not hidden in UI code
- Arc funding is user-signed in the browser while GenLayer control-plane writes stay server-side
- structured evidence is normalized before signing, storage, and verification
- verification jobs are persisted to disk and reconciled asynchronously
- scripts are typechecked separately with `pnpm typecheck:infra`
- local mode preserves fast iteration while hybrid mode is the intended production architecture

## Remaining Work

- replace the JSON file job store with a durable database and idempotent queue
- add real storage for media-backed evidence URLs instead of relying on user-hosted assets
- add contract and end-to-end tests against GenLayer dev tooling and Arc testnet fixtures
- move the orchestrator into a deployable service boundary with auth, observability, and secret management
