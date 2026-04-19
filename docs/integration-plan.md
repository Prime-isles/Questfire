# QuestFire Integration Plan

This document turns the QuestFire architecture into an implementation plan.

It is based on two source-of-truth assumptions:

- Arc docs are the source of truth for settlement, bridge, swap, and contract-side integration boundaries
- GenLayer docs are the source of truth for Intelligent Contract behavior, testing, and contract-to-contract interaction patterns

Relevant references:

- [Arc App Kit](https://docs.arc.network/app-kit)
- [Arc Bridge](https://docs.arc.network/app-kit/bridge)
- [Arc Swap](https://docs.arc.network/app-kit/swap)
- [Arc contract addresses](https://docs.arc.network/arc/references/contract-addresses)
- [Arc EVM compatibility](https://docs.arc.network/arc/references/evm-compatibility)
- [GenLayer Intelligent Contracts](https://docs.genlayer.com/developers/intelligent-contracts/introduction)
- [GenLayer image processing](https://docs.genlayer.com/developers/intelligent-contracts/features/image-processing)
- [GenLayer testing](https://docs.genlayer.com/developers/intelligent-contracts/testing)

## Goal

QuestFire should support:

- direct funding into Arc-side escrow
- GenLayer-based evaluation of quest completion
- claim-time payout routing
- optional in-protocol conversion for supported Arc-native settlement flows
- support for both internet-native quests and onchain quests

The orchestrator should remain a control-plane service, not a custody service.

## Final Responsibility Split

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
    ROUTER["ClaimRouter"]
  end

  F --> REG
  F --> ESC
  F --> ORCH
  IQ --> VER
  OQ --> VER
  ORCH --> VER
  ORCH --> ESC
  ORCH --> ROUTER
  ESC --> ROUTER
  ROUTER --> U
```

## Core Integration Principles

- `Registry` owns identity, spaces, memberships, plans, and admin state
- `Escrow` owns campaign and quest budget custody on Arc
- `FundingRouter` owns destination-side cross-chain funding execution on Arc
- `Verifier` owns the decision about whether a quest was completed
- `Orchestrator` owns submission dispatch, decision reconciliation, retries, and Arc-side authorization calls
- `ClaimRouter` owns payout preference resolution at claim time

## Funding Integration

### Target behavior

A sponsor should be able to fund a quest or campaign from another supported chain and have the destination-side funding flow assign the funds to the exact target without a second user action.

### Product behavior

1. Sponsor creates a quest or campaign in the app.
2. App computes the destination funding payload and the Arc `FundingRouter` address.
3. Sponsor chooses source chain and supported stablecoin.
4. App initiates bridge flow from the sponsor wallet.
5. Funds arrive at the Arc-side `FundingRouter`.
6. In the current V2.2 path, the orchestrator relays the stored funding intent into `FundingRouter`.
7. `FundingRouter` transfers the bridged stablecoin into `Escrow`.
8. `FundingRouter` assigns the funds to the exact quest or campaign.

### Funding phases

- `V2.2`
  Use Arc App Kit forwarding and bridge directly into `FundingRouter`, with the orchestrator acting as the destination executor after mint completion.

- `V2.3`
  Replace the relayed destination-execution step with a custom CCTP destination-message flow so the bridge carries deterministic funding instructions and the destination-side funding logic executes as part of the protocol flow itself.

### Contract responsibilities

- `QuestFundingRouter` must receive bridged stablecoins together with deterministic funding metadata
- `QuestFundingRouter` must reject replayed funding intents
- `QuestFundingRouter` must transfer bridged funds into `QuestRewardsEscrow` and assign them to the intended quest or campaign
- `QuestRewardsEscrow` must continue owning budget, fees, refunds, and reserved payout accounting
- `QuestRewardsEscrow` must distinguish budget, fees, refunds, and reserved payout amounts
- funding must not rely on the orchestrator as the holder of bridged assets

### Frontend responsibilities

- gather source chain, token, amount, and target quest or campaign
- surface estimate and route details before the user signs
- pass the funding router as the destination for supported bridge paths
- include deterministic funding payload data that the destination router can execute
- reconcile funding status after bridge completion

### Orchestrator responsibilities

- `V2.2`: indexing, reconciliation, and destination execution relay for the funding router
- `V2.3`: indexing and reconciliation only
- no custody role in either phase

## Verification Integration

### Target behavior

QuestFire should evaluate both internet-native quests and onchain quests through GenLayer when the decision requires non-deterministic interpretation, public evidence inspection, or richer reasoning than a deterministic contract check can provide.

### Product behavior

1. Participant submits proof.
2. App normalizes the submission payload.
3. Participant signs the submission intent.
4. Orchestrator dispatches the verification request to GenLayer.
5. Verifier evaluates the quest specification and proof payload.
6. Orchestrator reconciles the resulting decision.

### GenLayer contract responsibilities

- store normalized quest specs
- support `text`, `url`, and `image` evidence paths
- support onchain-aware quest specifications when the task includes transaction context, wallet-linked requirements, or protocol interaction expectations
- return structured decisions with status, confidence, and reasoning

### Orchestrator responsibilities

- submit verification jobs
- poll or reconcile pending jobs
- move degraded or ambiguous jobs into manual review when needed
- persist authoritative decision state for the app

### Current repository gap

The repo already has a GenLayer verifier and orchestrator path, but the verifier and protocol docs still carry older assumptions that need alignment with the current product direction.

## Claim Integration

### Target behavior

After approval, a participant should click `Claim` and choose how settlement completes.

Claim options should eventually include:

- direct payout in the reward asset
- payout with Arc-native conversion before settlement
- payout routed cross-chain in a supported payout asset
- payout routed through conversion plus bridge where supported by the final protocol design

### Product behavior

1. Participant opens claim UI.
2. App shows direct and conversion-aware settlement choices.
3. Participant chooses destination wallet, destination chain, and preferred stablecoin where supported.
4. App submits claim request to Arc-side routing logic.
5. ClaimRouter executes the correct settlement path.
6. Settlement result is recorded back into QuestFire state.

### ClaimRouter responsibilities

- validate that the claim is approved and not already paid
- read or receive the participant settlement preference
- decide whether the payout path is direct, conversion-aware, bridge-aware, or both
- move funds from escrow into the selected settlement route
- mark the claim as completed only once the settlement path is finalized

### Escrow responsibilities

- reserve reward units once the claim becomes authorized
- release funds only to approved routing paths
- prevent double claims

### Orchestrator responsibilities

- authorize claimability after GenLayer approval
- coordinate operational retries if the settlement route needs reconciliation
- avoid becoming the standard-path payout wallet

## Onchain Quest Integration

### Target behavior

QuestFire should support quests where proof depends on blockchain activity, not only public web evidence.

Examples:

- interacted with a target protocol
- completed a required transaction pattern
- held a required asset or balance at a relevant checkpoint
- participated in a campaign-specific wallet action

### Integration direction

- deterministic checks should live on Arc-side contracts when possible
- non-deterministic or contextual interpretation should still route through GenLayer
- submission payloads should support transaction hashes, wallet addresses, chain identifiers, and structured onchain metadata as canonical verification inputs

## Implementation Phases

### Phase 1: Contract boundary cleanup

- separate the current payout approval path from the future routing path
- keep `QuestRewardsEscrow` focused on custody and accounting
- introduce a dedicated `QuestClaimRouter` contract interface
- update protocol docs to reflect `text`, `url`, and `image` as the active evidence model

### Phase 2: Direct funding integration

- create the Arc-side `QuestFundingRouter`
- wire frontend funding flow to the router destination path for supported chains and assets
- route bridged funds through the router into escrow and assign them to the exact quest or campaign
- store funding reconciliation state without making the orchestrator the fund holder
- use forwarded minting plus orchestrator relay as the current production-grade bridge path

### Phase 3: Custom CCTP destination-message funding

- define a deterministic funding payload schema for quests and campaigns
- move source-side bridge initiation from plain recipient delivery to custom CCTP message delivery
- make destination-side funding execution part of the bridge message flow instead of a backend relay
- keep `QuestFundingRouter` as the destination executor, but remove the orchestrator from the normal-path funding completion step
- add replay, malformed-message, and partial-execution safety tests

### Phase 4: Verifier alignment

- update quest specification model for internet-native and onchain quests
- align GenLayer verifier input/output schema with claim authorization needs
- add direct-mode tests with `genlayer-test`
- add Studio or network-backed integration tests for critical verification paths

### Phase 5: ClaimRouter introduction

- create the Arc-side claim routing contract
- move payout-path selection out of escrow
- keep escrow responsible for release authorization and accounting only
- change frontend claim UX to capture settlement preference

### Phase 6: Conversion-aware settlement

- define the supported stablecoin set for Arc-native conversion
- define the minimum-output and slippage model for claim-time conversion
- integrate conversion-aware routing into ClaimRouter or the ClaimRouter execution path
- keep unsupported routes outside the normal path until explicitly designed

### Phase 7: Operational hardening

- persistence and replay-safe reconciliation for funding and claim routes
- observability for GenLayer latency, funding completion, claim routing success, and payout completion
- authenticated operator tooling for manual fallback review
- end-to-end tests for funding, verification, approval, and payout

## Data Model Changes

The current data model should be extended with:

- claim settlement preference
- destination chain identifier
- destination wallet
- preferred payout token
- route kind
- route status
- route transaction hashes
- route failure reason

## Recommended Contract Additions

- `QuestFundingRouter.sol`
- `QuestClaimRouter.sol`
- optional route-status events emitted by both escrow and router
- explicit authorization interface between escrow and claim router

## Recommended Frontend Additions

- funding route selector for supported source chains
- claim preference modal
- settlement route progress UI
- richer display for onchain quest requirements and proof payloads

## Recommended Orchestrator Changes

- keep GenLayer submission lifecycle management
- keep decision reconciliation and Arc-side authorization
- remove normal-path responsibility for bridge custody or payout custody
- support funding and claim state indexing only where needed

## Non-Goals For The First Integration Pass

- automatic support for every stablecoin on every chain
- generic intent routing outside the supported Arc/QuestFire settlement design
- a backend-owned treasury model for ordinary user funding or payout

## Deliverable Order

1. update contract boundaries
2. wire direct funding into escrow
3. align verifier schemas and tests
4. implement claim routing interface
5. add conversion-aware claim UX
6. harden persistence, observability, and end-to-end testing

## Short Version

QuestFire funding should be direct.
QuestFire verification should be GenLayer-driven.
QuestFire payout should be Arc-native and preference-aware.
The orchestrator should coordinate the protocol, not act as the protocol’s wallet.
