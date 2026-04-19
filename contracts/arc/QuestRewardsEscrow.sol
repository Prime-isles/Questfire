// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20 {
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 value) external returns (bool);
    function transferFrom(address from, address to, uint256 value) external returns (bool);
}

interface IQuestFireRegistry {
    function identityOfWallet(address wallet) external view returns (uint256);
    function isIdentityOwner(uint256 identityId, address wallet) external view returns (bool);
    function canManageSpace(uint256 spaceId, uint256 identityId) external view returns (bool);
    function isAdmin(address wallet) external view returns (bool);
    function activateSpacePlan(uint256 spaceId, uint8 plan) external;
    function downgradeSpacePlan(uint256 spaceId, uint8 plan) external;
}

contract QuestRewardsEscrow {
    uint8 public constant SPACE_PLAN_FREE = 0;
    uint8 public constant SPACE_PLAN_PRO = 1;

    enum ReviewMode {
        Manual,
        Automated,
        Both
    }

    enum AccountStatus {
        None,
        Funded,
        Active,
        Completed,
        Cancelled,
        Terminated
    }

    enum IntentStatus {
        None,
        Requested,
        Executing,
        Completed,
        Failed,
        Cancelled
    }

    enum TargetType {
        Quest,
        Campaign,
        Subscription
    }

    enum SpacePlanRefundAppealStatus {
        None,
        Pending,
        Rejected,
        Refunded
    }

    struct QuestAccount {
        bytes32 questId;
        uint256 ownerIdentityId;
        uint256 spaceId;
        bytes32 campaignId;
        ReviewMode reviewMode;
        AccountStatus status;
        address fundingToken;
        uint256 rewardPerCompletion;
        uint256 maxParticipants;
        uint256 totalBudget;
        uint256 reservedAmount;
        uint256 paidAmount;
        uint256 refundedAmount;
        uint256 platformFeeAccrued;
        uint64 startAt;
        uint64 endAt;
        bool exists;
    }

    struct CampaignAccount {
        bytes32 campaignId;
        uint256 ownerIdentityId;
        uint256 spaceId;
        AccountStatus status;
        address fundingToken;
        uint256 totalBudget;
        uint256 reservedAmount;
        uint256 paidAmount;
        uint256 refundedAmount;
        uint256 platformFeeAccrued;
        uint64 startAt;
        uint64 endAt;
        bool exists;
    }

    struct ClaimApproval {
        bool approved;
        address recipient;
        uint256 amount;
        uint64 deadline;
    }

    struct FundingIntent {
        bytes32 intentId;
        bytes32 targetId;
        TargetType targetType;
        IntentStatus status;
        uint256 requesterIdentityId;
        address requesterWallet;
        uint256 sourceChainId;
        uint256 destinationChainId;
        address tokenIn;
        address tokenOut;
        uint256 amountIn;
        uint256 minAmountOut;
        uint256 amountOut;
        address beneficiary;
        uint64 createdAt;
        uint64 updatedAt;
    }

    struct SpacePlanPayment {
        address payer;
        address token;
        uint256 amount;
        uint64 paidAt;
        uint64 refundedAt;
        bool exists;
    }

    struct SpacePlanRefundAppeal {
        uint256 appealId;
        uint256 spaceId;
        uint256 requesterIdentityId;
        address requesterWallet;
        address refundRecipient;
        string reason;
        SpacePlanRefundAppealStatus status;
        uint64 createdAt;
        uint64 resolvedAt;
    }

    address public owner;
    address public registry;
    address public claimRouter;
    bool private locked;

    uint256 public nextSpacePlanRefundAppealId = 1;

    mapping(address => bool) public allowedStablecoins;
    mapping(address => bool) public treasuryWhitelist;
    mapping(address => bool) public operatorWhitelist;

    mapping(bytes32 => QuestAccount) public quests;
    mapping(bytes32 => CampaignAccount) public campaigns;
    mapping(bytes32 => ClaimApproval) public claimApprovals;
    mapping(bytes32 => bool) public rewardedSubmissions;
    mapping(bytes32 => FundingIntent) public fundingIntents;
    mapping(address => uint256) public platformFeesByToken;
    mapping(address => uint256) public spacePlanFeesByToken;
    mapping(address => uint256) public accountedBalancesByToken;
    mapping(uint256 => SpacePlanPayment) public spacePlanPaymentsBySpace;
    mapping(uint256 => SpacePlanRefundAppeal) public spacePlanRefundAppeals;
    mapping(uint256 => uint256) public activeSpacePlanRefundAppealBySpace;
    uint256[] private _spacePlanRefundAppealIds;

    event OwnerTransferred(address indexed previousOwner, address indexed newOwner);
    event RegistryUpdated(address indexed registry);
    event ClaimRouterUpdated(address indexed claimRouter);
    event StablecoinUpdated(address indexed token, bool allowed);
    event TreasuryUpdated(address indexed treasury, bool allowed);
    event OperatorUpdated(address indexed operator, bool allowed);
    event QuestFunded(bytes32 indexed questId, address indexed token, uint256 budgetAmount, uint256 platformFeeAmount);
    event CampaignFunded(bytes32 indexed campaignId, address indexed token, uint256 budgetAmount, uint256 platformFeeAmount);
    event QuestBudgetIncreased(bytes32 indexed questId, uint256 addedBudget, uint256 addedFee);
    event CampaignBudgetIncreased(bytes32 indexed campaignId, uint256 addedBudget, uint256 addedFee);
    event ClaimApproved(bytes32 indexed questId, bytes32 indexed submissionId, address indexed recipient, uint256 amount);
    event ClaimReleasedToRouter(bytes32 indexed questId, bytes32 indexed submissionId, address indexed claimRouter, address token, uint256 amount);
    event QuestCancelled(bytes32 indexed questId, uint256 refundAmount, AccountStatus status);
    event CampaignCancelled(bytes32 indexed campaignId, uint256 refundAmount, AccountStatus status);
    event RefundIssued(bytes32 indexed targetId, uint8 indexed targetType, address indexed token, uint256 amount);
    event PlatformFeeWithdrawn(address indexed token, uint256 amount, address indexed to);
    event SpacePlanFeeWithdrawn(address indexed token, uint256 amount, address indexed to);
    event FundingIntentCreated(bytes32 indexed intentId, bytes32 indexed targetId, uint8 indexed targetType);
    event FundingIntentCompleted(bytes32 indexed intentId, uint256 amountOut);
    event FundingIntentFailed(bytes32 indexed intentId);
    event DirectBridgeFundingAllocated(bytes32 indexed targetId, uint8 indexed targetType, address indexed token, uint256 amount);
    event SpacePlanFunded(uint256 indexed spaceId, address indexed token, uint256 amount, uint8 plan, address indexed payer);
    event SpacePlanRefundAppealSubmitted(uint256 indexed appealId, uint256 indexed spaceId, address indexed requester, address refundRecipient);
    event SpacePlanRefundAppealRejected(uint256 indexed appealId);
    event SpacePlanRefundAppealApproved(uint256 indexed appealId, address indexed refundRecipient, address indexed token, uint256 amount);
    event SpacePlanDowngradedByAdmin(uint256 indexed spaceId, uint8 plan);

    modifier onlyOwner() {
        require(msg.sender == owner, "NOT_OWNER");
        _;
    }

    modifier onlyAdmin() {
        require(msg.sender == owner || IQuestFireRegistry(registry).isAdmin(msg.sender), "NOT_ADMIN");
        _;
    }

    modifier onlyOperator() {
        require(operatorWhitelist[msg.sender], "NOT_OPERATOR");
        _;
    }

    modifier onlyTreasury() {
        require(treasuryWhitelist[msg.sender], "NOT_TREASURY");
        _;
    }

    modifier onlyClaimRouter() {
        require(msg.sender == claimRouter, "NOT_CLAIM_ROUTER");
        _;
    }

    modifier nonReentrant() {
        require(!locked, "REENTRANCY");
        locked = true;
        _;
        locked = false;
    }

    modifier validRegistry() {
        require(registry != address(0), "REGISTRY_NOT_SET");
        _;
    }

    constructor(address initialOwner, address registryAddress, address[] memory initialStablecoins) {
        require(initialOwner != address(0), "INVALID_OWNER");
        require(registryAddress != address(0), "INVALID_REGISTRY");
        owner = initialOwner;
        registry = registryAddress;
        emit OwnerTransferred(address(0), initialOwner);
        emit RegistryUpdated(registryAddress);

        for (uint256 i = 0; i < initialStablecoins.length; i++) {
            _setStablecoin(initialStablecoins[i], true);
        }
    }

    function transferOwnership(address newOwner) external onlyOwner {
        require(newOwner != address(0), "INVALID_OWNER");
        emit OwnerTransferred(owner, newOwner);
        owner = newOwner;
    }

    function setRegistry(address registryAddress) external onlyOwner {
        require(registryAddress != address(0), "INVALID_REGISTRY");
        registry = registryAddress;
        emit RegistryUpdated(registryAddress);
    }

    function setStablecoin(address token, bool allowed) external onlyAdmin {
        _setStablecoin(token, allowed);
    }

    function setClaimRouter(address router) external onlyOwner {
        require(router != address(0), "INVALID_CLAIM_ROUTER");
        claimRouter = router;
        emit ClaimRouterUpdated(router);
    }

    function setTreasury(address treasury, bool allowed) external onlyAdmin {
        require(treasury != address(0), "INVALID_TREASURY");
        treasuryWhitelist[treasury] = allowed;
        emit TreasuryUpdated(treasury, allowed);
    }

    function setOperator(address operator, bool allowed) external onlyAdmin {
        require(operator != address(0), "INVALID_OPERATOR");
        operatorWhitelist[operator] = allowed;
        emit OperatorUpdated(operator, allowed);
    }

    function fundQuest(
        bytes32 questId,
        uint256 ownerIdentityId,
        uint256 spaceId,
        bytes32 campaignId,
        ReviewMode reviewMode,
        address token,
        uint256 rewardPerCompletion,
        uint256 maxParticipants,
        uint256 budgetAmount,
        uint256 platformFeeAmount,
        uint64 startAt,
        uint64 endAt
    ) external nonReentrant validRegistry {
        require(questId != bytes32(0), "INVALID_QUEST");
        require(_isAllowedStablecoin(token), "TOKEN_NOT_ALLOWED");
        require(!quests[questId].exists, "QUEST_EXISTS");
        require(maxParticipants > 0, "INVALID_MAX_PARTICIPANTS");
        require(rewardPerCompletion > 0, "INVALID_REWARD");
        _validateFundingAuthority(ownerIdentityId, spaceId, msg.sender);

        if (campaignId != bytes32(0)) {
            CampaignAccount storage campaign = campaigns[campaignId];
            require(campaign.exists, "CAMPAIGN_NOT_FOUND");
            require(campaign.status != AccountStatus.Cancelled && campaign.status != AccountStatus.Terminated, "CAMPAIGN_CLOSED");
            require(campaign.ownerIdentityId == ownerIdentityId, "CAMPAIGN_OWNER_MISMATCH");
            require(campaign.spaceId == spaceId, "CAMPAIGN_SPACE_MISMATCH");
            require(campaign.fundingToken == token, "CAMPAIGN_TOKEN_MISMATCH");
            require(budgetAmount == 0, "CAMPAIGN_QUEST_NO_BUDGET");
            require(platformFeeAmount == 0, "CAMPAIGN_QUEST_NO_FEE");
        } else {
            require(budgetAmount > 0, "INVALID_BUDGET");

            uint256 total = budgetAmount + platformFeeAmount;
            require(IERC20(token).transferFrom(msg.sender, address(this), total), "TRANSFER_FAILED");
            _recordIncomingFunds(token, total);
            platformFeesByToken[token] += platformFeeAmount;
        }

        quests[questId] = QuestAccount({
            questId: questId,
            ownerIdentityId: ownerIdentityId,
            spaceId: spaceId,
            campaignId: campaignId,
            reviewMode: reviewMode,
            status: AccountStatus.Funded,
            fundingToken: token,
            rewardPerCompletion: rewardPerCompletion,
            maxParticipants: maxParticipants,
            totalBudget: budgetAmount,
            reservedAmount: 0,
            paidAmount: 0,
            refundedAmount: 0,
            platformFeeAccrued: platformFeeAmount,
            startAt: startAt,
            endAt: endAt,
            exists: true
        });

        emit QuestFunded(questId, token, budgetAmount, platformFeeAmount);
    }

    function fundCampaign(
        bytes32 campaignId,
        uint256 ownerIdentityId,
        uint256 spaceId,
        address token,
        uint256 budgetAmount,
        uint256 platformFeeAmount,
        uint64 startAt,
        uint64 endAt
    ) external nonReentrant validRegistry {
        require(campaignId != bytes32(0), "INVALID_CAMPAIGN");
        require(_isAllowedStablecoin(token), "TOKEN_NOT_ALLOWED");
        require(!campaigns[campaignId].exists, "CAMPAIGN_EXISTS");
        require(budgetAmount > 0, "INVALID_BUDGET");
        _validateFundingAuthority(ownerIdentityId, spaceId, msg.sender);

        uint256 total = budgetAmount + platformFeeAmount;
        require(IERC20(token).transferFrom(msg.sender, address(this), total), "TRANSFER_FAILED");
        _recordIncomingFunds(token, total);

        campaigns[campaignId] = CampaignAccount({
            campaignId: campaignId,
            ownerIdentityId: ownerIdentityId,
            spaceId: spaceId,
            status: AccountStatus.Funded,
            fundingToken: token,
            totalBudget: budgetAmount,
            reservedAmount: 0,
            paidAmount: 0,
            refundedAmount: 0,
            platformFeeAccrued: platformFeeAmount,
            startAt: startAt,
            endAt: endAt,
            exists: true
        });

        platformFeesByToken[token] += platformFeeAmount;
        emit CampaignFunded(campaignId, token, budgetAmount, platformFeeAmount);
    }

    function fundQuestFromEscrowBalance(
        bytes32 questId,
        uint256 ownerIdentityId,
        uint256 spaceId,
        bytes32 campaignId,
        ReviewMode reviewMode,
        address token,
        uint256 rewardPerCompletion,
        uint256 maxParticipants,
        uint256 budgetAmount,
        uint256 platformFeeAmount,
        uint64 startAt,
        uint64 endAt
    ) external onlyOperator nonReentrant validRegistry {
        require(questId != bytes32(0), "INVALID_QUEST");
        require(_isAllowedStablecoin(token), "TOKEN_NOT_ALLOWED");
        require(!quests[questId].exists, "QUEST_EXISTS");
        require(maxParticipants > 0, "INVALID_MAX_PARTICIPANTS");
        require(rewardPerCompletion > 0, "INVALID_REWARD");

        if (campaignId != bytes32(0)) {
            CampaignAccount storage campaign = campaigns[campaignId];
            require(campaign.exists, "CAMPAIGN_NOT_FOUND");
            require(campaign.status != AccountStatus.Cancelled && campaign.status != AccountStatus.Terminated, "CAMPAIGN_CLOSED");
            require(campaign.ownerIdentityId == ownerIdentityId, "CAMPAIGN_OWNER_MISMATCH");
            require(campaign.spaceId == spaceId, "CAMPAIGN_SPACE_MISMATCH");
            require(campaign.fundingToken == token, "CAMPAIGN_TOKEN_MISMATCH");
            require(budgetAmount == 0, "CAMPAIGN_QUEST_NO_BUDGET");
            require(platformFeeAmount == 0, "CAMPAIGN_QUEST_NO_FEE");
        } else {
            require(budgetAmount > 0, "INVALID_BUDGET");
            uint256 total = budgetAmount + platformFeeAmount;
            _allocateUnassignedBalance(token, total);
            platformFeesByToken[token] += platformFeeAmount;
            emit DirectBridgeFundingAllocated(questId, uint8(TargetType.Quest), token, total);
        }

        quests[questId] = QuestAccount({
            questId: questId,
            ownerIdentityId: ownerIdentityId,
            spaceId: spaceId,
            campaignId: campaignId,
            reviewMode: reviewMode,
            status: AccountStatus.Funded,
            fundingToken: token,
            rewardPerCompletion: rewardPerCompletion,
            maxParticipants: maxParticipants,
            totalBudget: budgetAmount,
            reservedAmount: 0,
            paidAmount: 0,
            refundedAmount: 0,
            platformFeeAccrued: platformFeeAmount,
            startAt: startAt,
            endAt: endAt,
            exists: true
        });

        emit QuestFunded(questId, token, budgetAmount, platformFeeAmount);
    }

    function fundCampaignFromEscrowBalance(
        bytes32 campaignId,
        uint256 ownerIdentityId,
        uint256 spaceId,
        address token,
        uint256 budgetAmount,
        uint256 platformFeeAmount,
        uint64 startAt,
        uint64 endAt
    ) external onlyOperator nonReentrant validRegistry {
        require(campaignId != bytes32(0), "INVALID_CAMPAIGN");
        require(_isAllowedStablecoin(token), "TOKEN_NOT_ALLOWED");
        require(!campaigns[campaignId].exists, "CAMPAIGN_EXISTS");
        require(budgetAmount > 0, "INVALID_BUDGET");

        uint256 total = budgetAmount + platformFeeAmount;
        _allocateUnassignedBalance(token, total);

        campaigns[campaignId] = CampaignAccount({
            campaignId: campaignId,
            ownerIdentityId: ownerIdentityId,
            spaceId: spaceId,
            status: AccountStatus.Funded,
            fundingToken: token,
            totalBudget: budgetAmount,
            reservedAmount: 0,
            paidAmount: 0,
            refundedAmount: 0,
            platformFeeAccrued: platformFeeAmount,
            startAt: startAt,
            endAt: endAt,
            exists: true
        });

        platformFeesByToken[token] += platformFeeAmount;
        emit DirectBridgeFundingAllocated(campaignId, uint8(TargetType.Campaign), token, total);
        emit CampaignFunded(campaignId, token, budgetAmount, platformFeeAmount);
    }

    function increaseQuestBudget(bytes32 questId, uint256 budgetAmount, uint256 platformFeeAmount) external nonReentrant validRegistry {
        QuestAccount storage quest = quests[questId];
        require(quest.exists, "QUEST_NOT_FOUND");
        require(quest.status != AccountStatus.Cancelled && quest.status != AccountStatus.Terminated, "QUEST_CLOSED");
        require(quest.campaignId == bytes32(0), "CAMPAIGN_QUEST_INHERITS_BUDGET");
        require(budgetAmount > 0, "INVALID_BUDGET");
        _validateFundingAuthority(quest.ownerIdentityId, quest.spaceId, msg.sender);

        uint256 total = budgetAmount + platformFeeAmount;
        require(IERC20(quest.fundingToken).transferFrom(msg.sender, address(this), total), "TRANSFER_FAILED");
        _recordIncomingFunds(quest.fundingToken, total);

        quest.totalBudget += budgetAmount;
        quest.platformFeeAccrued += platformFeeAmount;
        platformFeesByToken[quest.fundingToken] += platformFeeAmount;

        emit QuestBudgetIncreased(questId, budgetAmount, platformFeeAmount);
    }

    function increaseCampaignBudget(bytes32 campaignId, uint256 budgetAmount, uint256 platformFeeAmount) external nonReentrant validRegistry {
        CampaignAccount storage campaign = campaigns[campaignId];
        require(campaign.exists, "CAMPAIGN_NOT_FOUND");
        require(campaign.status != AccountStatus.Cancelled && campaign.status != AccountStatus.Terminated, "CAMPAIGN_CLOSED");
        require(budgetAmount > 0, "INVALID_BUDGET");
        _validateFundingAuthority(campaign.ownerIdentityId, campaign.spaceId, msg.sender);

        uint256 total = budgetAmount + platformFeeAmount;
        require(IERC20(campaign.fundingToken).transferFrom(msg.sender, address(this), total), "TRANSFER_FAILED");
        _recordIncomingFunds(campaign.fundingToken, total);

        campaign.totalBudget += budgetAmount;
        campaign.platformFeeAccrued += platformFeeAmount;
        platformFeesByToken[campaign.fundingToken] += platformFeeAmount;

        emit CampaignBudgetIncreased(campaignId, budgetAmount, platformFeeAmount);
    }

    function approveClaim(
        bytes32 questId,
        bytes32 submissionId,
        address recipient,
        uint256 amount,
        uint64 deadline
    ) external onlyOperator {
        QuestAccount storage quest = quests[questId];
        require(quest.exists, "QUEST_NOT_FOUND");
        require(claimRouter != address(0), "CLAIM_ROUTER_NOT_SET");
        require(recipient != address(0), "INVALID_RECIPIENT");
        require(amount > 0, "INVALID_AMOUNT");
        require(!rewardedSubmissions[submissionId], "SUBMISSION_ALREADY_REWARDED");

        if (quest.campaignId != bytes32(0)) {
            CampaignAccount storage campaign = campaigns[quest.campaignId];
            require(campaign.exists, "CAMPAIGN_NOT_FOUND");
            require(_availableCampaignBudget(campaign) >= amount, "INSUFFICIENT_AVAILABLE_BUDGET");
            campaign.reservedAmount += amount;
        } else {
            require(_availableQuestBudget(quest) >= amount, "INSUFFICIENT_AVAILABLE_BUDGET");
        }

        claimApprovals[submissionId] = ClaimApproval({
            approved: true,
            recipient: recipient,
            amount: amount,
            deadline: deadline
        });

        quest.reservedAmount += amount;
        emit ClaimApproved(questId, submissionId, recipient, amount);
    }

    function releaseApprovedClaimToRouter(bytes32 questId, bytes32 submissionId)
        external
        onlyClaimRouter
        nonReentrant
        returns (address fundingToken, uint256 amount)
    {
        QuestAccount storage quest = quests[questId];
        ClaimApproval storage approval = claimApprovals[submissionId];

        require(quest.exists, "QUEST_NOT_FOUND");
        require(approval.approved, "CLAIM_NOT_APPROVED");
        require(block.timestamp <= approval.deadline, "CLAIM_EXPIRED");
        require(!rewardedSubmissions[submissionId], "SUBMISSION_ALREADY_REWARDED");

        rewardedSubmissions[submissionId] = true;
        quest.reservedAmount -= approval.amount;
        quest.paidAmount += approval.amount;

        if (quest.campaignId != bytes32(0)) {
            CampaignAccount storage campaign = campaigns[quest.campaignId];
            require(campaign.exists, "CAMPAIGN_NOT_FOUND");
            campaign.reservedAmount -= approval.amount;
            campaign.paidAmount += approval.amount;
        }

        _recordOutgoingFunds(quest.fundingToken, approval.amount);
        require(IERC20(quest.fundingToken).transfer(msg.sender, approval.amount), "ROUTER_TRANSFER_FAILED");
        emit ClaimReleasedToRouter(questId, submissionId, msg.sender, quest.fundingToken, approval.amount);

        fundingToken = quest.fundingToken;
        amount = approval.amount;
        delete claimApprovals[submissionId];
    }

    function requestFundingIntent(
        bytes32 intentId,
        bytes32 targetId,
        TargetType targetType,
        uint256 requesterIdentityId,
        uint256 sourceChainId,
        uint256 destinationChainId,
        address tokenIn,
        address tokenOut,
        uint256 amountIn,
        uint256 minAmountOut,
        address beneficiary
    ) external validRegistry {
        require(intentId != bytes32(0), "INVALID_INTENT");
        require(fundingIntents[intentId].status == IntentStatus.None, "INTENT_EXISTS");
        require(amountIn > 0, "INVALID_AMOUNT");
        require(beneficiary != address(0), "INVALID_BENEFICIARY");
        require(IQuestFireRegistry(registry).isIdentityOwner(requesterIdentityId, msg.sender), "NOT_IDENTITY_OWNER");

        fundingIntents[intentId] = FundingIntent({
            intentId: intentId,
            targetId: targetId,
            targetType: targetType,
            status: IntentStatus.Requested,
            requesterIdentityId: requesterIdentityId,
            requesterWallet: msg.sender,
            sourceChainId: sourceChainId,
            destinationChainId: destinationChainId,
            tokenIn: tokenIn,
            tokenOut: tokenOut,
            amountIn: amountIn,
            minAmountOut: minAmountOut,
            amountOut: 0,
            beneficiary: beneficiary,
            createdAt: uint64(block.timestamp),
            updatedAt: uint64(block.timestamp)
        });

        emit FundingIntentCreated(intentId, targetId, uint8(targetType));
    }

    function finalizeFundingIntent(bytes32 intentId, uint256 amountOut) external onlyOperator {
        FundingIntent storage intent = fundingIntents[intentId];
        require(intent.status == IntentStatus.Requested || intent.status == IntentStatus.Executing, "INVALID_INTENT_STATUS");
        require(amountOut >= intent.minAmountOut, "INSUFFICIENT_OUTPUT");

        intent.status = IntentStatus.Completed;
        intent.amountOut = amountOut;
        intent.updatedAt = uint64(block.timestamp);

        emit FundingIntentCompleted(intentId, amountOut);
    }

    function failFundingIntent(bytes32 intentId) external onlyOperator {
        FundingIntent storage intent = fundingIntents[intentId];
        require(intent.status == IntentStatus.Requested || intent.status == IntentStatus.Executing, "INVALID_INTENT_STATUS");
        intent.status = IntentStatus.Failed;
        intent.updatedAt = uint64(block.timestamp);
        emit FundingIntentFailed(intentId);
    }

    function fundSpacePlanUpgrade(uint256 spaceId, address token, uint256 amount, uint8 plan) external nonReentrant validRegistry {
        require(_isAllowedStablecoin(token), "TOKEN_NOT_ALLOWED");
        require(amount > 0, "INVALID_AMOUNT");
        require(plan == SPACE_PLAN_PRO, "INVALID_PLAN");

        uint256 identityId = IQuestFireRegistry(registry).identityOfWallet(msg.sender);
        require(identityId != 0, "IDENTITY_NOT_FOUND");
        require(IQuestFireRegistry(registry).canManageSpace(spaceId, identityId), "CANNOT_MANAGE_SPACE");

        SpacePlanPayment storage existingPayment = spacePlanPaymentsBySpace[spaceId];
        require(!existingPayment.exists || existingPayment.refundedAt != 0, "ACTIVE_PLAN_PAYMENT_EXISTS");
        require(activeSpacePlanRefundAppealBySpace[spaceId] == 0, "REFUND_APPEAL_PENDING");

        require(IERC20(token).transferFrom(msg.sender, address(this), amount), "TRANSFER_FAILED");
        _recordIncomingFunds(token, amount);

        spacePlanFeesByToken[token] += amount;
        spacePlanPaymentsBySpace[spaceId] = SpacePlanPayment({
            payer: msg.sender,
            token: token,
            amount: amount,
            paidAt: uint64(block.timestamp),
            refundedAt: 0,
            exists: true
        });

        IQuestFireRegistry(registry).activateSpacePlan(spaceId, plan);

        emit SpacePlanFunded(spaceId, token, amount, plan, msg.sender);
    }

    function submitSpacePlanRefundAppeal(uint256 spaceId, string calldata reason) external validRegistry returns (uint256) {
        require(bytes(reason).length > 0, "INVALID_REASON");

        uint256 identityId = IQuestFireRegistry(registry).identityOfWallet(msg.sender);
        require(identityId != 0, "IDENTITY_NOT_FOUND");
        require(IQuestFireRegistry(registry).canManageSpace(spaceId, identityId), "CANNOT_MANAGE_SPACE");
        require(activeSpacePlanRefundAppealBySpace[spaceId] == 0, "REFUND_APPEAL_PENDING");

        SpacePlanPayment storage payment = spacePlanPaymentsBySpace[spaceId];
        require(payment.exists, "PLAN_PAYMENT_NOT_FOUND");
        require(payment.refundedAt == 0, "PLAN_PAYMENT_ALREADY_REFUNDED");

        uint256 appealId = nextSpacePlanRefundAppealId++;
        spacePlanRefundAppeals[appealId] = SpacePlanRefundAppeal({
            appealId: appealId,
            spaceId: spaceId,
            requesterIdentityId: identityId,
            requesterWallet: msg.sender,
            refundRecipient: payment.payer,
            reason: reason,
            status: SpacePlanRefundAppealStatus.Pending,
            createdAt: uint64(block.timestamp),
            resolvedAt: 0
        });
        _spacePlanRefundAppealIds.push(appealId);
        activeSpacePlanRefundAppealBySpace[spaceId] = appealId;

        emit SpacePlanRefundAppealSubmitted(appealId, spaceId, msg.sender, payment.payer);
        return appealId;
    }

    function approveSpacePlanRefundAppeal(uint256 appealId) external onlyAdmin nonReentrant validRegistry {
        SpacePlanRefundAppeal storage appeal = spacePlanRefundAppeals[appealId];
        require(appeal.status == SpacePlanRefundAppealStatus.Pending, "INVALID_APPEAL_STATUS");

        SpacePlanPayment storage payment = spacePlanPaymentsBySpace[appeal.spaceId];
        require(payment.exists, "PLAN_PAYMENT_NOT_FOUND");
        require(payment.refundedAt == 0, "PLAN_PAYMENT_ALREADY_REFUNDED");
        require(spacePlanFeesByToken[payment.token] >= payment.amount, "INSUFFICIENT_FEES");

        spacePlanFeesByToken[payment.token] -= payment.amount;
        payment.refundedAt = uint64(block.timestamp);

        appeal.status = SpacePlanRefundAppealStatus.Refunded;
        appeal.resolvedAt = uint64(block.timestamp);
        activeSpacePlanRefundAppealBySpace[appeal.spaceId] = 0;

        IQuestFireRegistry(registry).downgradeSpacePlan(appeal.spaceId, SPACE_PLAN_FREE);
        _recordOutgoingFunds(payment.token, payment.amount);
        require(IERC20(payment.token).transfer(appeal.refundRecipient, payment.amount), "REFUND_FAILED");

        emit SpacePlanRefundAppealApproved(appealId, appeal.refundRecipient, payment.token, payment.amount);
    }

    function rejectSpacePlanRefundAppeal(uint256 appealId) external onlyAdmin {
        SpacePlanRefundAppeal storage appeal = spacePlanRefundAppeals[appealId];
        require(appeal.status == SpacePlanRefundAppealStatus.Pending, "INVALID_APPEAL_STATUS");

        appeal.status = SpacePlanRefundAppealStatus.Rejected;
        appeal.resolvedAt = uint64(block.timestamp);
        activeSpacePlanRefundAppealBySpace[appeal.spaceId] = 0;

        emit SpacePlanRefundAppealRejected(appealId);
    }

    function adminDowngradeSpacePlan(uint256 spaceId) external onlyAdmin validRegistry {
        IQuestFireRegistry(registry).downgradeSpacePlan(spaceId, SPACE_PLAN_FREE);
        emit SpacePlanDowngradedByAdmin(spaceId, SPACE_PLAN_FREE);
    }

    function getSpacePlanRefundAppealIds() external view returns (uint256[] memory) {
        return _spacePlanRefundAppealIds;
    }

    function cancelQuest(bytes32 questId) external nonReentrant validRegistry {
        QuestAccount storage quest = quests[questId];
        require(quest.exists, "QUEST_NOT_FOUND");
        _validateFundingAuthority(quest.ownerIdentityId, quest.spaceId, msg.sender);
        require(quest.paidAmount == 0 && quest.reservedAmount == 0, "ADMIN_CANCEL_REQUIRED");

        if (quest.campaignId != bytes32(0)) {
            quest.status = AccountStatus.Cancelled;
            emit QuestCancelled(questId, 0, AccountStatus.Cancelled);
            return;
        }

        uint256 refundAmount = _availableQuestBudget(quest);
        quest.refundedAmount += refundAmount;
        quest.status = AccountStatus.Cancelled;

        _recordOutgoingFunds(quest.fundingToken, refundAmount);
        require(IERC20(quest.fundingToken).transfer(msg.sender, refundAmount), "REFUND_FAILED");
        emit QuestCancelled(questId, refundAmount, AccountStatus.Cancelled);
    }

    function cancelCampaign(bytes32 campaignId) external nonReentrant validRegistry {
        CampaignAccount storage campaign = campaigns[campaignId];
        require(campaign.exists, "CAMPAIGN_NOT_FOUND");
        _validateFundingAuthority(campaign.ownerIdentityId, campaign.spaceId, msg.sender);
        require(campaign.paidAmount == 0 && campaign.reservedAmount == 0, "ADMIN_CANCEL_REQUIRED");

        uint256 refundAmount = _availableCampaignBudget(campaign);
        campaign.refundedAmount += refundAmount;
        campaign.status = AccountStatus.Cancelled;

        _recordOutgoingFunds(campaign.fundingToken, refundAmount);
        require(IERC20(campaign.fundingToken).transfer(msg.sender, refundAmount), "REFUND_FAILED");
        emit CampaignCancelled(campaignId, refundAmount, AccountStatus.Cancelled);
    }

    function adminCancelQuest(bytes32 questId) external onlyAdmin nonReentrant {
        QuestAccount storage quest = quests[questId];
        require(quest.exists, "QUEST_NOT_FOUND");

        if (quest.campaignId != bytes32(0)) {
            quest.status = AccountStatus.Terminated;
            emit QuestCancelled(questId, 0, AccountStatus.Terminated);
            return;
        }

        uint256 refundAmount = _availableQuestBudget(quest);
        quest.refundedAmount += refundAmount;
        quest.status = AccountStatus.Terminated;

        _recordOutgoingFunds(quest.fundingToken, refundAmount);
        require(IERC20(quest.fundingToken).transfer(msg.sender, refundAmount), "REFUND_FAILED");
        emit QuestCancelled(questId, refundAmount, AccountStatus.Terminated);
    }

    function adminCancelCampaign(bytes32 campaignId) external onlyAdmin nonReentrant {
        CampaignAccount storage campaign = campaigns[campaignId];
        require(campaign.exists, "CAMPAIGN_NOT_FOUND");

        uint256 refundAmount = _availableCampaignBudget(campaign);
        campaign.refundedAmount += refundAmount;
        campaign.status = AccountStatus.Terminated;

        _recordOutgoingFunds(campaign.fundingToken, refundAmount);
        require(IERC20(campaign.fundingToken).transfer(msg.sender, refundAmount), "REFUND_FAILED");
        emit CampaignCancelled(campaignId, refundAmount, AccountStatus.Terminated);
    }

    function refundUnusedBudget(bytes32 targetId, TargetType targetType, uint256 amount) external nonReentrant validRegistry {
        require(amount > 0, "INVALID_AMOUNT");

        if (targetType == TargetType.Quest) {
            QuestAccount storage quest = quests[targetId];
            require(quest.exists, "QUEST_NOT_FOUND");
            require(quest.campaignId == bytes32(0), "CAMPAIGN_QUEST_INHERITS_BUDGET");
            _validateFundingAuthority(quest.ownerIdentityId, quest.spaceId, msg.sender);
            require(_availableQuestBudget(quest) >= amount, "INSUFFICIENT_AVAILABLE_BUDGET");
            quest.refundedAmount += amount;
            _recordOutgoingFunds(quest.fundingToken, amount);
            require(IERC20(quest.fundingToken).transfer(msg.sender, amount), "REFUND_FAILED");
            emit RefundIssued(targetId, uint8(targetType), quest.fundingToken, amount);
            return;
        }

        CampaignAccount storage campaign = campaigns[targetId];
        require(campaign.exists, "CAMPAIGN_NOT_FOUND");
        _validateFundingAuthority(campaign.ownerIdentityId, campaign.spaceId, msg.sender);
        require(_availableCampaignBudget(campaign) >= amount, "INSUFFICIENT_AVAILABLE_BUDGET");
        campaign.refundedAmount += amount;
        _recordOutgoingFunds(campaign.fundingToken, amount);
        require(IERC20(campaign.fundingToken).transfer(msg.sender, amount), "REFUND_FAILED");
        emit RefundIssued(targetId, uint8(targetType), campaign.fundingToken, amount);
    }

    function withdrawPlatformFees(address token, uint256 amount, address to) external onlyTreasury nonReentrant {
        require(to != address(0), "INVALID_RECIPIENT");
        require(platformFeesByToken[token] >= amount, "INSUFFICIENT_FEES");
        platformFeesByToken[token] -= amount;
        _recordOutgoingFunds(token, amount);
        require(IERC20(token).transfer(to, amount), "TRANSFER_FAILED");
        emit PlatformFeeWithdrawn(token, amount, to);
    }

    function withdrawSpacePlanFees(address token, uint256 amount, address to) external onlyTreasury nonReentrant {
        require(to != address(0), "INVALID_RECIPIENT");
        require(spacePlanFeesByToken[token] >= amount, "INSUFFICIENT_FEES");
        spacePlanFeesByToken[token] -= amount;
        _recordOutgoingFunds(token, amount);
        require(IERC20(token).transfer(to, amount), "TRANSFER_FAILED");
        emit SpacePlanFeeWithdrawn(token, amount, to);
    }

    function availableQuestBudget(bytes32 questId) external view returns (uint256) {
        return _availableQuestBudget(quests[questId]);
    }

    function availableCampaignBudget(bytes32 campaignId) external view returns (uint256) {
        return _availableCampaignBudget(campaigns[campaignId]);
    }

    function getQuestFundingToken(bytes32 questId) external view returns (address) {
        QuestAccount storage quest = quests[questId];
        require(quest.exists, "QUEST_NOT_FOUND");
        return quest.fundingToken;
    }

    function _availableQuestBudget(QuestAccount storage quest) internal view returns (uint256) {
        if (quest.campaignId != bytes32(0)) {
            CampaignAccount storage campaign = campaigns[quest.campaignId];
            if (!campaign.exists) {
                return 0;
            }

            return _availableCampaignBudget(campaign);
        }

        return quest.totalBudget - quest.reservedAmount - quest.paidAmount - quest.refundedAmount;
    }

    function _availableCampaignBudget(CampaignAccount storage campaign) internal view returns (uint256) {
        return campaign.totalBudget - campaign.reservedAmount - campaign.paidAmount - campaign.refundedAmount;
    }

    function _recordIncomingFunds(address token, uint256 amount) internal {
        if (amount == 0) {
            return;
        }

        accountedBalancesByToken[token] += amount;
    }

    function _recordOutgoingFunds(address token, uint256 amount) internal {
        if (amount == 0) {
            return;
        }

        require(accountedBalancesByToken[token] >= amount, "ACCOUNTING_UNDERFLOW");
        accountedBalancesByToken[token] -= amount;
    }

    function _unassignedTokenBalance(address token) internal view returns (uint256) {
        uint256 actualBalance = IERC20(token).balanceOf(address(this));
        uint256 accountedBalance = accountedBalancesByToken[token];
        if (actualBalance <= accountedBalance) {
            return 0;
        }

        return actualBalance - accountedBalance;
    }

    function _allocateUnassignedBalance(address token, uint256 amount) internal {
        require(_unassignedTokenBalance(token) >= amount, "INSUFFICIENT_UNASSIGNED_BALANCE");
        accountedBalancesByToken[token] += amount;
    }

    function _validateFundingAuthority(uint256 identityId, uint256 spaceId, address actor) internal view {
        if (identityId == 0 && spaceId == 0) {
            require(actor != address(0), "INVALID_ACTOR");
            return;
        }
        require(IQuestFireRegistry(registry).isIdentityOwner(identityId, actor), "NOT_IDENTITY_OWNER");
        if (spaceId != 0) {
            require(IQuestFireRegistry(registry).canManageSpace(spaceId, identityId), "CANNOT_MANAGE_SPACE");
        }
    }

    function _isAllowedStablecoin(address token) internal view returns (bool) {
        return token != address(0) && allowedStablecoins[token];
    }

    function _setStablecoin(address token, bool allowed) internal {
        require(token != address(0), "INVALID_TOKEN");
        allowedStablecoins[token] = allowed;
        emit StablecoinUpdated(token, allowed);
    }
}
