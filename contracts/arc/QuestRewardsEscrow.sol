// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20 {
    function transfer(address to, uint256 value) external returns (bool);
    function transferFrom(address from, address to, uint256 value) external returns (bool);
}

contract QuestRewardsEscrow {
    bytes32 private constant EIP712_DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 private constant CLAIM_REWARD_TYPEHASH =
        keccak256("ClaimReward(bytes32 campaignId,bytes32 submissionId,address recipient,uint256 amount,uint256 deadline)");
    bytes32 private constant NAME_HASH = keccak256("Questfire Rewards Escrow");
    bytes32 private constant VERSION_HASH = keccak256("1");

    struct Campaign {
        address sponsor;
        address token;
        uint256 budgetAmount;
        uint256 platformFeeAmount;
        uint256 reservedRewards;
        uint256 releasedRewards;
        uint256 refundedAmount;
        bool feeCollected;
        bool active;
        bool closed;
    }

    address public operator;
    address public payoutSigner;
    address public treasury;
    bool private locked;

    mapping(address => bool) public whitelistedTokens;
    mapping(bytes32 => Campaign) public campaigns;
    mapping(bytes32 => bool) public rewardedSubmissions;

    event CampaignFunded(
        bytes32 indexed campaignId,
        address indexed sponsor,
        address indexed token,
        uint256 budgetAmount,
        uint256 platformFeeAmount
    );
    event RewardReleased(
        bytes32 indexed campaignId,
        bytes32 indexed submissionId,
        address indexed recipient,
        address token,
        uint256 amount
    );
    event CampaignClosed(bytes32 indexed campaignId);
    event CampaignCancelled(bytes32 indexed campaignId, address indexed sponsor, address indexed token, uint256 refundAmount);
    event RefundIssued(bytes32 indexed campaignId, address indexed recipient, address indexed token, uint256 amount);
    event PlatformFeeCollected(bytes32 indexed campaignId, address indexed token, uint256 amount);
    event OperatorUpdated(address indexed operator);
    event PayoutSignerUpdated(address indexed payoutSigner);
    event TreasuryUpdated(address indexed treasury);
    event TokenWhitelistUpdated(address indexed token, bool allowed);

    modifier onlyOperator() {
        require(msg.sender == operator, "NOT_OPERATOR");
        _;
    }

    modifier nonReentrant() {
        require(!locked, "REENTRANCY");
        locked = true;
        _;
        locked = false;
    }

    constructor(
        address initialOperator,
        address initialTreasury,
        address initialPayoutSigner,
        address[] memory initialWhitelistedTokens
    ) {
        require(initialOperator != address(0), "INVALID_OPERATOR");
        require(initialTreasury != address(0), "INVALID_TREASURY");
        require(initialPayoutSigner != address(0), "INVALID_PAYOUT_SIGNER");
        require(initialWhitelistedTokens.length > 0, "NO_TOKENS");

        operator = initialOperator;
        treasury = initialTreasury;
        payoutSigner = initialPayoutSigner;

        for (uint256 i = 0; i < initialWhitelistedTokens.length; i++) {
            _setWhitelistedToken(initialWhitelistedTokens[i], true);
        }
    }

    function fundCampaign(
        bytes32 campaignId,
        address token,
        uint256 budgetAmount,
        uint256 platformFeeAmount
    ) external nonReentrant {
        require(campaignId != bytes32(0), "INVALID_CAMPAIGN");
        require(token != address(0), "INVALID_TOKEN");
        require(whitelistedTokens[token], "TOKEN_NOT_ALLOWED");
        require(budgetAmount > 0, "INVALID_BUDGET");

        Campaign storage campaign = campaigns[campaignId];
        require(!campaign.active, "CAMPAIGN_EXISTS");

        uint256 totalAmount = budgetAmount + platformFeeAmount;
        require(IERC20(token).transferFrom(msg.sender, address(this), totalAmount), "TRANSFER_FAILED");

        campaigns[campaignId] = Campaign({
            sponsor: msg.sender,
            token: token,
            budgetAmount: budgetAmount,
            platformFeeAmount: platformFeeAmount,
            reservedRewards: budgetAmount,
            releasedRewards: 0,
            refundedAmount: 0,
            feeCollected: false,
            active: true,
            closed: false
        });

        emit CampaignFunded(campaignId, msg.sender, token, budgetAmount, platformFeeAmount);
    }

    function claimReward(
        bytes32 campaignId,
        bytes32 submissionId,
        address recipient,
        uint256 amount,
        uint256 deadline,
        bytes calldata signature
    ) external nonReentrant {
        require(msg.sender == recipient, "NOT_RECIPIENT");
        require(recipient != address(0), "INVALID_RECIPIENT");
        require(submissionId != bytes32(0), "INVALID_SUBMISSION");
        require(amount > 0, "INVALID_AMOUNT");
        require(block.timestamp <= deadline, "CLAIM_EXPIRED");
        require(!rewardedSubmissions[submissionId], "SUBMISSION_ALREADY_REWARDED");
        require(_recoverClaimSigner(campaignId, submissionId, recipient, amount, deadline, signature) == payoutSigner, "INVALID_SIGNATURE");

        Campaign storage campaign = campaigns[campaignId];
        require(campaign.active, "CAMPAIGN_INACTIVE");
        require(!campaign.closed, "CAMPAIGN_CLOSED");
        require(_availableRewardBalance(campaign) >= amount, "INSUFFICIENT_REWARDS");

        rewardedSubmissions[submissionId] = true;
        campaign.releasedRewards += amount;

        require(IERC20(campaign.token).transfer(recipient, amount), "PAYOUT_FAILED");
        emit RewardReleased(campaignId, submissionId, recipient, campaign.token, amount);
    }

    function closeCampaign(bytes32 campaignId) external onlyOperator {
        Campaign storage campaign = campaigns[campaignId];
        require(campaign.active, "CAMPAIGN_INACTIVE");
        require(!campaign.closed, "CAMPAIGN_ALREADY_CLOSED");

        campaign.closed = true;
        emit CampaignClosed(campaignId);
    }

    function cancelCampaign(bytes32 campaignId) external nonReentrant {
        Campaign storage campaign = campaigns[campaignId];
        require(msg.sender == campaign.sponsor || msg.sender == operator, "NOT_AUTHORIZED");
        require(campaign.active, "CAMPAIGN_INACTIVE");
        require(!campaign.closed, "CAMPAIGN_ALREADY_CLOSED");
        require(campaign.releasedRewards == 0, "REWARDS_ALREADY_RELEASED");
        require(!campaign.feeCollected, "FEE_ALREADY_COLLECTED");

        campaign.closed = true;
        campaign.refundedAmount = campaign.budgetAmount;
        campaign.feeCollected = true;

        uint256 refundAmount = campaign.budgetAmount + campaign.platformFeeAmount;
        require(IERC20(campaign.token).transfer(campaign.sponsor, refundAmount), "REFUND_FAILED");

        emit CampaignClosed(campaignId);
        emit CampaignCancelled(campaignId, campaign.sponsor, campaign.token, refundAmount);
    }

    function refundUnusedBudget(bytes32 campaignId, uint256 amount) external nonReentrant {
        Campaign storage campaign = campaigns[campaignId];
        require(msg.sender == campaign.sponsor || msg.sender == operator, "NOT_AUTHORIZED");
        require(campaign.closed, "CAMPAIGN_NOT_CLOSED");
        require(amount > 0, "INVALID_AMOUNT");
        require(_availableRewardBalance(campaign) >= amount, "INSUFFICIENT_AVAILABLE_BALANCE");

        campaign.refundedAmount += amount;
        require(IERC20(campaign.token).transfer(campaign.sponsor, amount), "REFUND_FAILED");

        emit RefundIssued(campaignId, campaign.sponsor, campaign.token, amount);
    }

    function collectPlatformFee(bytes32 campaignId) external nonReentrant {
        Campaign storage campaign = campaigns[campaignId];
        require(msg.sender == treasury || msg.sender == operator, "NOT_AUTHORIZED");
        require(campaign.active, "CAMPAIGN_INACTIVE");
        require(!campaign.feeCollected, "FEE_ALREADY_COLLECTED");

        campaign.feeCollected = true;
        require(IERC20(campaign.token).transfer(treasury, campaign.platformFeeAmount), "FEE_TRANSFER_FAILED");

        emit PlatformFeeCollected(campaignId, campaign.token, campaign.platformFeeAmount);
    }

    function setOperator(address newOperator) external onlyOperator {
        require(newOperator != address(0), "INVALID_OPERATOR");
        operator = newOperator;
        emit OperatorUpdated(newOperator);
    }

    function setPayoutSigner(address newPayoutSigner) external onlyOperator {
        require(newPayoutSigner != address(0), "INVALID_PAYOUT_SIGNER");
        payoutSigner = newPayoutSigner;
        emit PayoutSignerUpdated(newPayoutSigner);
    }

    function setTreasury(address newTreasury) external {
        require(msg.sender == treasury || msg.sender == operator, "NOT_AUTHORIZED");
        require(newTreasury != address(0), "INVALID_TREASURY");
        treasury = newTreasury;
        emit TreasuryUpdated(newTreasury);
    }

    function setWhitelistedToken(address token, bool allowed) external onlyOperator {
        _setWhitelistedToken(token, allowed);
    }

    function availableRewardBalance(bytes32 campaignId) external view returns (uint256) {
        return _availableRewardBalance(campaigns[campaignId]);
    }

    function _availableRewardBalance(Campaign memory campaign) internal pure returns (uint256) {
        return campaign.budgetAmount - campaign.releasedRewards - campaign.refundedAmount;
    }

    function _recoverClaimSigner(
        bytes32 campaignId,
        bytes32 submissionId,
        address recipient,
        uint256 amount,
        uint256 deadline,
        bytes calldata signature
    ) internal view returns (address) {
        require(signature.length == 65, "INVALID_SIGNATURE_LENGTH");

        bytes32 structHash = keccak256(
            abi.encode(CLAIM_REWARD_TYPEHASH, campaignId, submissionId, recipient, amount, deadline)
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", _domainSeparatorV4(), structHash));

        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly {
            r := calldataload(signature.offset)
            s := calldataload(add(signature.offset, 32))
            v := byte(0, calldataload(add(signature.offset, 64)))
        }

        if (v < 27) {
            v += 27;
        }
        require(v == 27 || v == 28, "INVALID_SIGNATURE_V");

        return ecrecover(digest, v, r, s);
    }

    function _domainSeparatorV4() internal view returns (bytes32) {
        return keccak256(
            abi.encode(
                EIP712_DOMAIN_TYPEHASH,
                NAME_HASH,
                VERSION_HASH,
                block.chainid,
                address(this)
            )
        );
    }

    function _setWhitelistedToken(address token, bool allowed) internal {
        require(token != address(0), "INVALID_TOKEN");
        whitelistedTokens[token] = allowed;
        emit TokenWhitelistUpdated(token, allowed);
    }
}
