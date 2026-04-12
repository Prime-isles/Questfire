# Questfire Protocol Architecture

## System Goal

Questfire turns sponsored internet tasks into a verifiable, escrow-backed workflow:

- sponsors lock reward budgets before work begins
- participants submit public evidence for task completion
- verification is performed by a GenLayer Intelligent Contract
- approved payouts are claimed from Arc escrow

The system deliberately splits value settlement from evidence evaluation instead of forcing both concerns into one execution environment.

## Why The Stack Is Split

### Arc: funding and payout settlement

Arc is the settlement layer for Questfire.

That choice matches Arc’s documented properties:

- Arc Testnet uses USDC as the native gas token
- Arc documents deterministic finality as a core network feature
- Arc is EVM-compatible, which keeps escrow and claim logic straightforward

Arc references:

- [Welcome to Arc](https://docs.arc.network/arc/concepts/welcome-to-arc)
- [Connect to Arc](https://docs.arc.network/arc/references/connect-to-arc)
- [Gas and Fees](https://docs.arc.network/arc/references/gas-and-fees)

### GenLayer: verification and decisioning

GenLayer is the verification layer for Questfire.

That choice matches GenLayer’s documented model:

- Intelligent Contracts can perform non-deterministic work
- web content can be fetched during contract execution
- validator consensus is reached through the Equivalence Principle
- contracts can return structured decisions instead of binary deterministic checks only

GenLayer references:

- [Architecture Overview of Decentralized Applications Using GenLayer](https://docs.genlayer.com/developers/decentralized-applications/architecture-overview)
- [The Equivalence Principle](https://docs.genlayer.com/developers/intelligent-contracts/equivalence-principle)
- [Web Access](https://docs.genlayer.com/developers/intelligent-contracts/features/web-access)

## Responsibility Split

### Arc owns

- campaign funding
- escrow custody of reward budgets
- platform fee collection
- participant reward release
- refund and cancellation mechanics
- final financial state

### GenLayer owns

- quest verification specs
- submission evaluation
- public web evidence retrieval where needed
- approval or rejection decisions
- confidence and decision reasoning

### The application layer owns

- sponsor and participant UX
- typed submission intent signing
- orchestrator APIs
- persistence of quest and job state
- synchronization between Arc receipts and GenLayer decisions
- manual fallback review when automation cannot safely finalize

## End-To-End Flow

1. A sponsor creates a quest in the frontend.
2. The sponsor funds the quest on Arc through `QuestRewardsEscrow`.
3. The quest is published and registered in the GenLayer verifier.
4. A participant submits evidence and signs a typed submission intent.
5. The orchestrator sends `verify_submission` to the GenLayer contract.
6. The GenLayer verifier evaluates the submission against the registered quest spec.
7. If approved, the orchestrator signs an Arc claim authorization for the participant.
8. The participant claims the reward from Arc escrow.
9. The application reconciles verification and payout state back into the user-facing submission record.

## Verification Model

Questfire currently supports four evidence types:

- `text`
- `url`
- `image`
- `video`

All evidence is normalized into canonical JSON before signing, storage, and verification.

Example:

```json
{
  "type": "url",
  "url": "https://x.com/example/status/123",
  "text": ""
}
```

### Why normalization matters

Questfire uses the same normalized payload across:

- wallet-signed submission intents
- orchestrator persistence
- GenLayer verification input

That eliminates ambiguity between what the participant submitted and what the verifier evaluated.

### URL quest behavior

URL quests are treated as fetch-and-confirm tasks, not as screenshot-only tasks.

The verifier now:

- receives the quest objective plus explicit verification guidance
- fetches public content from the submitted URL
- uses fetched content as primary evidence when the task itself is URL-based
- rejects only when the requirement cannot be confirmed from the submitted payload and public evidence

This is important for growth quests such as public X posts, landing pages, campaigns, referral pages, and other externally hosted actions where the proof is the URL itself.

## Contract Surfaces

### Arc contract

[`contracts/arc/QuestRewardsEscrow.sol`](/C:/Users/LDC/Documents/Questfire-quests/contracts/arc/QuestRewardsEscrow.sol:1)

Key functions:

- `fundCampaign`
- `claimReward`
- `cancelCampaign`
- `refundUnusedBudget`
- `collectPlatformFee`

The contract enforces:

- sponsor-funded escrow
- payout signer authorization
- one-time reward release per submission
- explicit campaign close and refund paths

### GenLayer contract

[`contracts/genlayer/QuestArenaVerifier.py`](/C:/Users/LDC/Documents/Questfire-quests/contracts/genlayer/QuestArenaVerifier.py:1)

Key functions:

- `register_quest`
- `verify_submission`
- `get_quest`
- `get_submission_result`

The contract stores normalized quest specs and submission decisions, then uses GenLayer non-deterministic execution to evaluate whether a submission satisfies the task.

## Orchestrator Role

[`scripts/server/handlers.ts`](/C:/Users/LDC/Documents/Questfire-quests/scripts/server/handlers.ts:1)

The orchestrator is the control plane between the frontend, Arc, and GenLayer.

It exposes endpoints for:

- quest registration
- quest publication and cancellation
- verification submission
- submission status reconciliation
- manual decision override
- Arc claim authorization
- claim completion recording

This keeps private keys and control-plane writes off the frontend while preserving a single application workflow.

## Data and State

Questfire persists two operational datasets:

- published quests
- hybrid verification jobs

In local development these can fall back to JSON files under `runtime-data/`.
In deployment they can be backed by Neon Postgres through the request handlers.

## Trust And Failure Handling

Questfire is built around explicit failure boundaries:

- Arc custody does not depend on GenLayer availability
- GenLayer verification does not require direct access to Arc signing keys
- the orchestrator can move jobs into manual review when GenLayer outcomes are degraded or ambiguous
- participants only claim rewards after an approval is materialized into a signed Arc authorization

This separation is important because verification failure and settlement failure should not be the same class of incident.

## Current Design Choice

The current product is optimized for public, inspectable proofs rather than private uploads.

That means:

- text is submitted directly
- non-text evidence is submitted as a public URL
- image and video quests currently assume externally retrievable assets
- browser-only file proofs are intentionally not part of the hybrid verification path

## Production Hardening Still Ahead

The repository already demonstrates the core protocol split. The remaining production work is operational rather than conceptual:

- stronger persistence and queuing for verification jobs
- observability around verification latency and payout success
- authenticated operator tooling
- asset storage for richer proof types
- end-to-end tests against deployed Arc and GenLayer environments
