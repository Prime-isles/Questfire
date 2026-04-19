// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20FundingAsset {
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 value) external returns (bool);
}

interface IQuestRewardsEscrowFundingTarget {
    enum ReviewMode {
        Manual,
        Automated,
        Both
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
    ) external;

    function fundCampaignFromEscrowBalance(
        bytes32 campaignId,
        uint256 ownerIdentityId,
        uint256 spaceId,
        address token,
        uint256 budgetAmount,
        uint256 platformFeeAmount,
        uint64 startAt,
        uint64 endAt
    ) external;
}

contract QuestFundingRouter {
    enum TargetType {
        Quest,
        Campaign
    }

    struct FundingEnvelope {
        TargetType targetType;
        bytes payload;
    }

    struct QuestFundingPayload {
        bytes32 intentId;
        bytes32 questId;
        uint256 ownerIdentityId;
        uint256 spaceId;
        bytes32 campaignId;
        IQuestRewardsEscrowFundingTarget.ReviewMode reviewMode;
        address token;
        uint256 rewardPerCompletion;
        uint256 maxParticipants;
        uint256 budgetAmount;
        uint256 platformFeeAmount;
        uint64 startAt;
        uint64 endAt;
    }

    struct CampaignFundingPayload {
        bytes32 intentId;
        bytes32 campaignId;
        uint256 ownerIdentityId;
        uint256 spaceId;
        address token;
        uint256 budgetAmount;
        uint256 platformFeeAmount;
        uint64 startAt;
        uint64 endAt;
    }

    address public owner;
    address public escrow;
    address public bridgeToken;
    address public bridgeExecutor;
    bool private locked;

    mapping(bytes32 => bool) public executedFundingIntents;

    event OwnerTransferred(address indexed previousOwner, address indexed newOwner);
    event EscrowUpdated(address indexed escrow);
    event BridgeTokenUpdated(address indexed token);
    event BridgeExecutorUpdated(address indexed executor);
    event FundingIntentExecuted(bytes32 indexed intentId, bytes32 indexed targetId, uint8 indexed targetType, address token, uint256 totalAmount);

    modifier onlyOwner() {
        require(msg.sender == owner, "NOT_OWNER");
        _;
    }

    modifier onlyBridgeExecutor() {
        require(msg.sender == bridgeExecutor, "NOT_BRIDGE_EXECUTOR");
        _;
    }

    modifier nonReentrant() {
        require(!locked, "REENTRANCY");
        locked = true;
        _;
        locked = false;
    }

    constructor(
        address initialOwner,
        address escrowAddress,
        address bridgeTokenAddress,
        address bridgeExecutorAddress
    ) {
        require(initialOwner != address(0), "INVALID_OWNER");
        require(escrowAddress != address(0), "INVALID_ESCROW");
        require(bridgeTokenAddress != address(0), "INVALID_BRIDGE_TOKEN");
        require(bridgeExecutorAddress != address(0), "INVALID_BRIDGE_EXECUTOR");

        owner = initialOwner;
        escrow = escrowAddress;
        bridgeToken = bridgeTokenAddress;
        bridgeExecutor = bridgeExecutorAddress;

        emit OwnerTransferred(address(0), initialOwner);
        emit EscrowUpdated(escrowAddress);
        emit BridgeTokenUpdated(bridgeTokenAddress);
        emit BridgeExecutorUpdated(bridgeExecutorAddress);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        require(newOwner != address(0), "INVALID_OWNER");
        emit OwnerTransferred(owner, newOwner);
        owner = newOwner;
    }

    function setEscrow(address escrowAddress) external onlyOwner {
        require(escrowAddress != address(0), "INVALID_ESCROW");
        escrow = escrowAddress;
        emit EscrowUpdated(escrowAddress);
    }

    function setBridgeToken(address bridgeTokenAddress) external onlyOwner {
        require(bridgeTokenAddress != address(0), "INVALID_BRIDGE_TOKEN");
        bridgeToken = bridgeTokenAddress;
        emit BridgeTokenUpdated(bridgeTokenAddress);
    }

    function setBridgeExecutor(address bridgeExecutorAddress) external onlyOwner {
        require(bridgeExecutorAddress != address(0), "INVALID_BRIDGE_EXECUTOR");
        bridgeExecutor = bridgeExecutorAddress;
        emit BridgeExecutorUpdated(bridgeExecutorAddress);
    }

    function executeFundingMessage(bytes calldata messageBody)
        external
        onlyBridgeExecutor
        nonReentrant
        returns (bytes32 intentId)
    {
        FundingEnvelope memory envelope = abi.decode(messageBody, (FundingEnvelope));
        if (envelope.targetType == TargetType.Quest) {
            return _executeQuestFunding(abi.decode(envelope.payload, (QuestFundingPayload)));
        }

        return _executeCampaignFunding(abi.decode(envelope.payload, (CampaignFundingPayload)));
    }

    function executeQuestFunding(QuestFundingPayload calldata payload)
        external
        onlyBridgeExecutor
        nonReentrant
        returns (bytes32 intentId)
    {
        return _executeQuestFunding(payload);
    }

    function executeCampaignFunding(CampaignFundingPayload calldata payload)
        external
        onlyBridgeExecutor
        nonReentrant
        returns (bytes32 intentId)
    {
        return _executeCampaignFunding(payload);
    }

    function _executeQuestFunding(QuestFundingPayload memory payload) internal returns (bytes32 intentId) {
        require(payload.intentId != bytes32(0), "INVALID_INTENT");
        require(payload.questId != bytes32(0), "INVALID_QUEST");
        require(payload.token == bridgeToken, "UNSUPPORTED_BRIDGE_TOKEN");
        require(payload.campaignId == bytes32(0), "CAMPAIGN_QUEST_FUND_VIA_CAMPAIGN");
        require(payload.rewardPerCompletion > 0, "INVALID_REWARD");
        require(payload.maxParticipants > 0, "INVALID_MAX_PARTICIPANTS");

        uint256 totalAmount = payload.budgetAmount + payload.platformFeeAmount;
        require(totalAmount > 0, "INVALID_TOTAL_AMOUNT");
        _consumeIntent(payload.intentId);
        _moveFundsIntoEscrow(payload.token, totalAmount);

        IQuestRewardsEscrowFundingTarget(escrow).fundQuestFromEscrowBalance(
            payload.questId,
            payload.ownerIdentityId,
            payload.spaceId,
            payload.campaignId,
            payload.reviewMode,
            payload.token,
            payload.rewardPerCompletion,
            payload.maxParticipants,
            payload.budgetAmount,
            payload.platformFeeAmount,
            payload.startAt,
            payload.endAt
        );

        emit FundingIntentExecuted(payload.intentId, payload.questId, uint8(TargetType.Quest), payload.token, totalAmount);
        return payload.intentId;
    }

    function _executeCampaignFunding(CampaignFundingPayload memory payload) internal returns (bytes32 intentId) {
        require(payload.intentId != bytes32(0), "INVALID_INTENT");
        require(payload.campaignId != bytes32(0), "INVALID_CAMPAIGN");
        require(payload.token == bridgeToken, "UNSUPPORTED_BRIDGE_TOKEN");

        uint256 totalAmount = payload.budgetAmount + payload.platformFeeAmount;
        require(totalAmount > 0, "INVALID_TOTAL_AMOUNT");
        _consumeIntent(payload.intentId);
        _moveFundsIntoEscrow(payload.token, totalAmount);

        IQuestRewardsEscrowFundingTarget(escrow).fundCampaignFromEscrowBalance(
            payload.campaignId,
            payload.ownerIdentityId,
            payload.spaceId,
            payload.token,
            payload.budgetAmount,
            payload.platformFeeAmount,
            payload.startAt,
            payload.endAt
        );

        emit FundingIntentExecuted(payload.intentId, payload.campaignId, uint8(TargetType.Campaign), payload.token, totalAmount);
        return payload.intentId;
    }

    function _consumeIntent(bytes32 intentId) internal {
        require(!executedFundingIntents[intentId], "INTENT_ALREADY_EXECUTED");
        executedFundingIntents[intentId] = true;
    }

    function _moveFundsIntoEscrow(address token, uint256 amount) internal {
        require(IERC20FundingAsset(token).balanceOf(address(this)) >= amount, "INSUFFICIENT_ROUTER_BALANCE");
        require(IERC20FundingAsset(token).transfer(escrow, amount), "ESCROW_TRANSFER_FAILED");
    }
}
