# QuestFire Funding Router Architecture

This document describes the target cross-chain funding architecture for QuestFire.

It follows the product goal that users should fund a quest or campaign from another chain with one signature, without a second Arc-side funding action.

## Why this exists

The current high-level bridge flow can move USDC to Arc, but moving money to Arc is not the same thing as assigning that money to a specific quest or campaign.

That split creates the failure mode you hit:

1. funds arrive on Arc
2. funds are safe
3. the target quest or campaign is still not funded because assignment never happened

The funding router removes that split from the destination-side contract architecture.

## Target flow

1. The app prepares a deterministic funding payload for a quest or campaign.
2. The sponsor signs a cross-chain funding transaction on the source chain.
3. Bridged USDC lands at `QuestFundingRouter` on Arc.
4. `QuestFundingRouter` transfers the bridged USDC into `QuestRewardsEscrow`.
5. `QuestFundingRouter` immediately calls the escrow's `fundQuestFromEscrowBalance` or `fundCampaignFromEscrowBalance`.
6. The quest or campaign becomes funded on Arc without a second user action.

## Contract roles

### `QuestFundingRouter`

Owns destination-side cross-chain funding execution.

Responsibilities:

- receive bridged stablecoins on Arc
- validate the funding payload
- reject replayed funding intents
- push the bridged balance into escrow
- assign the balance to the intended quest or campaign

### `QuestRewardsEscrow`

Owns custody and accounting.

Responsibilities:

- budget accounting
- platform fee accounting
- payout reservation and releases
- refunds and cancellations

The escrow should not need to understand source-chain bridge execution. It only needs to account for destination-side funds that have already arrived.

## Current status

QuestFire now has a working V2.2 version of this architecture:

- the frontend bridges to `QuestFundingRouter`
- Circle forwarding mints directly to that contract
- the orchestrator relays the destination-side funding execution into the router

That means users only sign once, and funds bridge into protocol contracts instead of user wallets, but the final funding assignment is still backend-triggered.

## V2.3 target

The full V2.3 upgrade removes that backend-triggered completion step from the normal path.

That version would:

- carry deterministic quest or campaign funding instructions inside the CCTP destination message itself
- let destination-side funding execute as part of the bridge protocol flow
- keep `QuestFundingRouter` as the contract executor while reducing the orchestrator to indexing and reconciliation

## Why this is still the right direction

This architecture turns QuestFire from:

- a quest product that can bridge money

into:

- a cross-chain escrow product where funding instructions and settlement are part of the same protocol flow

That is the right direction for a platform that wants to support:

- fund from any supported chain
- settle into Arc-side escrow
- map funds directly to a target campaign or quest
- avoid a second user-side signing step on Arc
