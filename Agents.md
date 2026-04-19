use pnpm not npm 
use the genlayer docs as the source of truth for everything genlayer 
use arc network docs as the source of truth for everything arc https://docs.arc.network/arc/concepts/welcome-to-arc
you are to follow according to my plan, don't ever try to minimize instead tell me the limitations and what you planed to do and if i accept 


## QuestFire V2 Roadmap

### Current (V2 Core)
- Identity system: on-chain identity via registry contract (name, bio, image)
- Spaces: organization-level sub-dashboards tied to identities (free/pro plans)
- Campaign mode: long-running multi-quest programs under pro spaces
- Sub-quests: tasks tied to a parent quest with completion conditions
- Track-based filtering: DeFi, NFT, GameFi, Web3, etc.
- Review methods: manual, automated (intelligent contract), or both
- FCFS quest completion: quests stay active until budget exhausted or deadline
- Admin controls: whitelist-only, quest termination, fee withdrawal
- Wallet-gated access for client dashboard and participant pages

### Contracts (V2)
- **Escrow**: multi-stablecoin vault, separate fee/reward sections, subscription fees, refund logic, contract-to-contract interactions
- **Registry**: identity CRUD, space management (up to 100 spaces/wallet), admin blacklisting, space deletion
- **Intelligent Contract**: AI-powered evaluator for automated review, handles image/URL/text evidence types

### Planned (V2.2)
- Cross-chain escrow via Arc App Kit and forwarded minting (fund from any chain, bridge directly into QuestFire protocol contracts on Arc)
- Multi-reward selection: participants choose their preferred stablecoin at claim time
- Cross-chain reward claiming: claim rewards on any chain, auto-bridge from Arc
- Orchestrator backend services for bridging, conversion, and destination execution where the bridge itself does not yet carry task-specific settlement instructions

### Planned (V2.3)
- Custom CCTP destination-message funding flow instead of backend-led post-bridge assignment
- Bridge payloads carry deterministic quest/campaign funding instructions, not only token delivery
- Destination-side funding auto-executes through `QuestFundingRouter` without a backend executor in the normal path
- Full protocol upgrade from "bridge then backend finalizes funding" to "bridge and funding assignment are one destination-side CCTP flow"
- Replay-safe, message-safe contract handling for custom funding payloads
- Creator-authorized manual claim approvals for escrow, so manual-review quests are approved by the quest owner or authorized space reviewer instead of a generic platform operator
- Creator-signed approval relay flow where the backend relays a creator or space-moderator approval to escrow while the contract verifies quest-scoped review authority
- Foundation for deeper cross-chain payout automation beyond the current relayed model

### UI Notes
- Video task type removed (focus on image, URL, text)
- Admin page hidden from landing, accessible via /main/admin
- Client dashboard shows only active quests, past quests on separate page
- Space dashboard mirrors client dashboard with member management
- Campaign quests inherit budget from campaign, no individual token selection
