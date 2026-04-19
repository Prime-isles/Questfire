# QuestFire

QuestFire is a stablecoin-native quest and campaign protocol for onchain growth.

Brands and communities use it to fund outcomes, not impressions. Participants complete internet-native tasks and onchain quests. GenLayer evaluates whether the work actually satisfies the brief. Arc settles the money flow with stablecoin-native funding, payout, and claim-time routing.

The point is simple: campaign budgets should be escrowed, task completion should be verifiable, and payouts should settle like financial infrastructure instead of like spreadsheet operations.

## What QuestFire Is Building

QuestFire sits at the intersection of two systems with different strengths:

- `GenLayer` handles non-deterministic evaluation
- `Arc` handles deterministic settlement

That split matters.

Traditional bounty systems usually fail in one of four places:

- budgets are not actually locked before work begins
- verification is manual and inconsistent
- payout logic lives offchain in an operator dashboard
- cross-chain user flows break the product into separate tools

They also usually force a false choice:

- onchain quests settle cleanly but often stop at rigid, shallow verification
- internet-native quests support richer tasks but usually collapse back into manual review and manual payout

QuestFire is being built to remove those failures from the default path.

In QuestFire:

- sponsors fund reward budgets up front
- tasks can be reviewed manually, automatically, or both
- quests can be internet-native, onchain, or blended across both
- GenLayer evaluates whether a submission satisfies the quest
- approved claims settle through Arc-native payout rails
- users can claim directly or choose payout preferences at claim time

This repository is the implementation of that product direction.

## Product Thesis

QuestFire is not a generic bounty board.

It is infrastructure for verifiable campaign spend.

That means the product is designed for teams that want to answer all of these questions with one system:

- was the campaign budget actually committed?
- did the participant really complete the task?
- can the payout be released without manual treasury work?
- can the reward experience feel native even when the user starts on another chain?

If those questions are answered in different systems, the workflow breaks. QuestFire is designed so they can be answered in one protocol surface.

## Why Arc And GenLayer

### Arc

QuestFire uses Arc as the settlement layer because Arc is built around stablecoin-native financial infrastructure.

- Arc is EVM-compatible
- Arc uses stablecoin-denominated gas and balances
- Arc is designed around deterministic finality
- Arc exposes crosschain and FX-oriented primitives that fit treasury and payout products

Relevant Arc documentation:

- [Welcome to Arc](https://docs.arc.network/arc/concepts/welcome-to-arc)
- [Arc system architecture](https://docs.arc.network/arc/concepts/system-overview)
- [EVM compatibility](https://docs.arc.network/arc/references/evm-compatibility)
- [App Kit](https://docs.arc.network/app-kit)
- [Contract addresses](https://docs.arc.network/arc/references/contract-addresses)

### GenLayer

QuestFire uses GenLayer as the decision layer because task verification is not purely deterministic.

- Intelligent Contracts can reason over real-world evidence
- web content can be fetched during evaluation
- image-based evidence can be processed inside contract logic
- validator consensus can still be reached for non-deterministic work

Relevant GenLayer documentation:

- [Introduction to Intelligent Contracts](https://docs.genlayer.com/developers/intelligent-contracts/introduction)
- [Image Processing](https://docs.genlayer.com/developers/intelligent-contracts/features/image-processing)
- [Interacting with Intelligent Contracts](https://docs.genlayer.com/developers/intelligent-contracts/features/interacting-with-intelligent-contracts)
- [Testing Intelligent Contracts](https://docs.genlayer.com/developers/intelligent-contracts/testing)

## QuestFire V2 Direction

### Current V2 Core

- onchain identity via a registry contract
- spaces as organization-level operating surfaces
- campaign mode for multi-quest programs
- sub-quests tied to parent quests
- track-based quest filtering
- manual, automated, or hybrid review
- FCFS quest completion until budget exhaustion or deadline
- admin controls for whitelist, termination, and fee withdrawal
- wallet-gated client and participant flows

### V2.2 Direction

- cross-chain funding into Arc-backed escrow
- claim-time payout routing instead of manual treasury handling
- optional in-protocol conversion for supported Arc-native settlement flows
- orchestrator services focused on verification, coordination, and destination execution where bridge flows still need a backend relay

### V2.3 Direction

- custom CCTP destination-message funding instead of backend-finalized post-bridge assignment
- deterministic funding payloads carried inside the cross-chain message itself
- `FundingRouter` execution as part of the destination-side bridge flow, not as a separate backend-triggered completion step
- movement from "one user signature plus backend relay" to "one user signature plus protocol-native destination execution"
- creator-authorized manual escrow approvals so manual-review quests are approved by the quest owner or authorized space reviewer, not only by a generic operator path
- creator-signed approval relay flow where the backend relays a creator or moderator approval and escrow verifies quest-scoped authority onchain
- protocol hardening around replay protection, malformed message rejection, and destination-side auto-assignment guarantees

## Target Split

The intended system boundary is:

```mermaid
flowchart LR
  U["User Wallet"] --> F["QuestFire App"]

  subgraph TASKS["Quest Surfaces"]
    IQ["Internet-Native Quests"]
    OQ["Onchain Quests"]
  end

  subgraph CONTROL["Decision + Coordination"]
    ORCH["Orchestrator"]
    VER["GenLayer Verifier"]
  end

  subgraph ARC["Settlement Layer On Arc"]
    REG["Registry"]
    ESC["Escrow"]
    FUND["FundingRouter"]
    ROUTER["ClaimRouter"]
  end

  F --> REG
  F --> FUND
  F --> ORCH
  IQ --> VER
  OQ --> VER
  ORCH --> VER
  ORCH --> ESC
  FUND --> ESC
  ORCH --> ROUTER
  ESC --> ROUTER
  ROUTER --> U
```

### What each part owns

- `Frontend App`
  Owns sponsor and participant UX, wallet flows, funding initiation, claim preferences, and state presentation.
  It should make internet-native and onchain quest flows feel like one product, not two disconnected modules.

- `GenLayer Verifier`
  Owns the actual decision about whether a task was completed.
  That includes evaluating public evidence, structured submission payloads, and quests whose proof depends partly on onchain activity and partly on interpreted context.

- `Orchestrator`
  Owns control-plane work: submission dispatch, reconciliation, retries, and translating approved GenLayer outcomes into Arc contract actions.

- `Escrow`
  Owns budget custody, accounting, reward reservation, fees, cancellation, and refunds.

- `FundingRouter`
  Owns cross-chain funding allocation on Arc.
  It should receive bridged stablecoins, push them into escrow, and assign them to the intended quest or campaign in the same destination-side funding flow.

- `ClaimRouter`
  Owns claim-time settlement routing.
  This is where direct payout, conversion-aware payout, and bridge-aware payout should be coordinated on the Arc side.

### What the orchestrator should not be

The orchestrator should not be the normal money-moving middleman.

Its job is to coordinate verification and authorization, not to custody user funds or act as the protocol treasury operator for ordinary funding and payout flows.

That distinction is central to the product.

## Integration Plan

The implementation plan for funding, verification, onchain quest support, and claim routing lives in:

- [docs/integration-plan.md](/C:/Users/LDC/Documents/Questfire-quests/docs/integration-plan.md)
- [docs/funding-router-architecture.md](/C:/Users/LDC/Documents/Questfire-quests/docs/funding-router-architecture.md)

That document is the repo-level execution plan for:

- direct funding into Arc-side escrow
- GenLayer-based evaluation for internet-native and onchain quests
- claim-time routing through a dedicated `ClaimRouter`
- keeping the orchestrator focused on verification and coordination rather than custody, while documenting the path from the current relayed bridge model to the future custom-CCTP destination-message model

## End-To-End Flow

1. A sponsor creates a quest or campaign.
2. The sponsor funds reward budget into Arc-side escrow.
3. The quest specification is registered for GenLayer evaluation.
4. A participant submits proof.
5. The orchestrator sends the verification request to GenLayer.
6. GenLayer returns an approval or rejection decision.
7. If approved, the orchestrator authorizes the Arc-side claim path.
8. The participant clicks `Claim` and selects payout preference.
9. Arc-side settlement logic completes the payout path.

## Quest Surfaces

QuestFire is designed for more than one class of campaign work.

- `Internet-native quests`
  Social tasks, content tasks, referral actions, landing-page verification, proof-by-URL, and public evidence workflows.

- `Onchain quests`
  Wallet-linked actions, protocol participation, holdings-based conditions, transaction-linked tasks, and campaign objectives that are partly or fully observable onchain.

The important point is not where the quest starts. The important point is that funding, verification, and settlement should still feel like one coherent system.

## What This Repository Contains

- `contracts/arc/QuestFireRegistry.sol`
  Identity, spaces, membership, and subscription state.

- `contracts/arc/QuestRewardsEscrow.sol`
  Reward custody, campaign funding, fees, refunds, and claim approvals.

- `contracts/arc/QuestFundingRouter.sol`
  Destination-side cross-chain funding router for assigning bridged funds to quests and campaigns.

- `contracts/genlayer/QuestArenaVerifier.py`
  GenLayer Intelligent Contract for evaluating submission evidence.

- `scripts/server/handlers.ts`
  Request-driven orchestration layer for registration, verification, reconciliation, and Arc-side authorization.

- `src/lib/protocol/*`
  Frontend adapters for Arc, GenLayer, submission intents, and orchestrator communication.

## Evidence Model

QuestFire is currently focused on evidence types that fit public verification flows:

- `text`
- `url`
- `image`

All evidence is normalized before signing, storage, and verification so the participant submission, the orchestrator payload, and the GenLayer verifier all operate on the same canonical input.

## Running The Project

### Local UI mode

Use this for fast product iteration without live chain dependencies.

```bash
pnpm install
pnpm dev
```

### Hybrid mode

Use this when exercising the Arc + GenLayer path.

1. Copy `.env.example` to `.env` and fill the required values.
2. Install dependencies:

```bash
pnpm install
```

3. Deploy the Arc escrow contract:

```bash
pnpm arc:deploy:escrow
```

4. Deploy the GenLayer verifier:

```bash
pnpm genlayer:deploy:verifier
```

5. Start the orchestrator:

```bash
pnpm orchestrator:serve
```

6. Start the frontend:

```bash
pnpm dev
```

## Production Shape

The intended production topology is:

- frontend application
- Arc contracts for registry, escrow, and claim routing
- GenLayer verifier contracts for decisioning
- control-plane orchestration for verification lifecycle and reconciliation
- persistent storage for published quests, submissions, and operational job state

## Validation Commands

```bash
pnpm test
pnpm typecheck:infra
pnpm build
```

## Closing View

QuestFire is being built as campaign infrastructure for the stablecoin internet.

It combines:

- deterministic money movement
- non-deterministic proof evaluation
- claim-time settlement preferences

That is the product surface this repository is moving toward.
