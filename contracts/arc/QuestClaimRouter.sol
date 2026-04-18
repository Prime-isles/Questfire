// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20RouterAsset {
    function approve(address spender, uint256 value) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 value) external returns (bool);
}

interface IQuestRewardsEscrowRouterSource {
    function claimApprovals(bytes32 submissionId) external view returns (
        bool approved,
        address recipient,
        uint256 amount,
        uint64 deadline
    );

    function rewardedSubmissions(bytes32 submissionId) external view returns (bool);
    function getQuestFundingToken(bytes32 questId) external view returns (address);
    function releaseApprovedClaimToRouter(bytes32 questId, bytes32 submissionId) external returns (address fundingToken, uint256 amount);
}

interface IArcBridgeContract {
    struct BridgeParams {
        uint256 amount;
        uint256 maxFee;
        uint256 fee;
        bytes32 mintRecipient;
        bytes32 destinationCaller;
        address burnToken;
        address feeRecipient;
        uint32 destinationDomain;
        uint32 minFinalityThreshold;
    }

    function bridgeWithPreapproval(BridgeParams calldata bridgeParams) external;
    function bridgeWithPreapprovalAndHook(BridgeParams calldata bridgeParams, bytes calldata hookData) external;
}

interface IArcAdapterContract {
    enum PermitType {
        None,
        EIP2612
    }

    struct Instruction {
        address target;
        bytes data;
        uint256 value;
        address tokenIn;
        uint256 amountToApprove;
        address tokenOut;
        uint256 minTokenOut;
    }

    struct TokenRecipient {
        address token;
        address beneficiary;
    }

    struct ExecutionParams {
        Instruction[] instructions;
        TokenRecipient[] tokens;
        uint256 execId;
        uint256 deadline;
        bytes metadata;
    }

    struct TokenInput {
        PermitType permitType;
        address token;
        uint256 amount;
        bytes permitCalldata;
    }

    function execute(
        ExecutionParams calldata params,
        TokenInput[] calldata tokenInputs,
        bytes calldata signature
    ) external payable;
}

contract QuestClaimRouter {
    enum RouteKind {
        Direct,
        Swap,
        Bridge,
        SwapBridge
    }

    enum RouteStatus {
        None,
        Executing,
        Completed
    }

    struct SwapExecutionRequest {
        bool enabled;
        IArcAdapterContract.ExecutionParams executeParams;
        bytes signature;
        address tokenInAddress;
        uint256 inputAmount;
        address expectedOutputToken;
        uint256 minExpectedOutput;
    }

    struct BridgeExecutionRequest {
        bool enabled;
        uint256 maxFee;
        uint32 minFinalityThreshold;
    }

    struct ClaimRoute {
        bytes32 routeId;
        bytes32 questId;
        bytes32 submissionId;
        address claimant;
        address recipient;
        address sourceToken;
        address preferredPayoutToken;
        uint256 amount;
        uint256 amountOut;
        uint256 destinationChainId;
        RouteKind routeKind;
        RouteStatus status;
        uint64 createdAt;
        uint64 updatedAt;
    }

    uint32 private constant ARC_CCTP_DOMAIN = 26;
    uint32 private constant BASE_SEPOLIA_CCTP_DOMAIN = 6;
    uint32 private constant ETHEREUM_SEPOLIA_CCTP_DOMAIN = 0;
    uint32 private constant DEFAULT_MIN_FINALITY_THRESHOLD = 65;
    bytes32 private constant ZERO_BYTES32 = bytes32(0);
    bytes private constant CCTP_FORWARD_HOOK_DATA =
        hex"636374702d666f72776172640000000000000000000000000000000000000000";

    address public owner;
    address public escrow;
    address public adapterContract;
    address public bridgeContract;
    address public usdcToken;
    bool private locked;

    mapping(bytes32 => ClaimRoute) public claimRoutes;

    event OwnerTransferred(address indexed previousOwner, address indexed newOwner);
    event EscrowUpdated(address indexed escrow);
    event AdapterContractUpdated(address indexed adapterContract);
    event BridgeContractUpdated(address indexed bridgeContract);
    event UsdcTokenUpdated(address indexed usdcToken);
    event ClaimRouteExecuted(
        bytes32 indexed routeId,
        bytes32 indexed questId,
        bytes32 indexed submissionId,
        address recipient,
        address sourceToken,
        address payoutToken,
        uint256 amountIn,
        uint256 amountOut,
        uint256 destinationChainId,
        uint8 routeKind
    );

    modifier onlyOwner() {
        require(msg.sender == owner, "NOT_OWNER");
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
        address adapterAddress,
        address bridgeAddress,
        address usdcAddress
    ) {
        require(initialOwner != address(0), "INVALID_OWNER");
        require(escrowAddress != address(0), "INVALID_ESCROW");
        require(adapterAddress != address(0), "INVALID_ADAPTER");
        require(bridgeAddress != address(0), "INVALID_BRIDGE");
        require(usdcAddress != address(0), "INVALID_USDC");

        owner = initialOwner;
        escrow = escrowAddress;
        adapterContract = adapterAddress;
        bridgeContract = bridgeAddress;
        usdcToken = usdcAddress;

        emit OwnerTransferred(address(0), initialOwner);
        emit EscrowUpdated(escrowAddress);
        emit AdapterContractUpdated(adapterAddress);
        emit BridgeContractUpdated(bridgeAddress);
        emit UsdcTokenUpdated(usdcAddress);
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

    function setAdapterContract(address adapterAddress) external onlyOwner {
        require(adapterAddress != address(0), "INVALID_ADAPTER");
        adapterContract = adapterAddress;
        emit AdapterContractUpdated(adapterAddress);
    }

    function setBridgeContract(address bridgeAddress) external onlyOwner {
        require(bridgeAddress != address(0), "INVALID_BRIDGE");
        bridgeContract = bridgeAddress;
        emit BridgeContractUpdated(bridgeAddress);
    }

    function setUsdcToken(address usdcAddress) external onlyOwner {
        require(usdcAddress != address(0), "INVALID_USDC");
        usdcToken = usdcAddress;
        emit UsdcTokenUpdated(usdcAddress);
    }

    function claimReward(
        bytes32 questId,
        bytes32 submissionId,
        address recipient,
        uint256 destinationChainId,
        address preferredPayoutToken,
        SwapExecutionRequest calldata swapRequest,
        BridgeExecutionRequest calldata bridgeRequest
    ) external nonReentrant returns (bytes32 routeId) {
        require(recipient != address(0), "INVALID_RECIPIENT");

        IQuestRewardsEscrowRouterSource source = IQuestRewardsEscrowRouterSource(escrow);
        (
            bool approved,
            address approvedRecipient,
            uint256 approvedAmount,
            uint64 deadline
        ) = source.claimApprovals(submissionId);

        require(approved, "CLAIM_NOT_APPROVED");
        require(msg.sender == approvedRecipient, "NOT_APPROVED_RECIPIENT");
        require(block.timestamp <= deadline, "CLAIM_EXPIRED");
        require(!source.rewardedSubmissions(submissionId), "SUBMISSION_ALREADY_REWARDED");

        address fundingToken = source.getQuestFundingToken(questId);
        address payoutToken = preferredPayoutToken == address(0) ? fundingToken : preferredPayoutToken;
        RouteKind routeKind = _classifyRoute(block.chainid, destinationChainId, fundingToken, payoutToken);

        _validateRouteExecution(routeKind, fundingToken, payoutToken, swapRequest, bridgeRequest);

        routeId = keccak256(
            abi.encodePacked(
                questId,
                submissionId,
                msg.sender,
                recipient,
                destinationChainId,
                payoutToken,
                block.timestamp
            )
        );

        claimRoutes[routeId] = ClaimRoute({
            routeId: routeId,
            questId: questId,
            submissionId: submissionId,
            claimant: msg.sender,
            recipient: recipient,
            sourceToken: fundingToken,
            preferredPayoutToken: payoutToken,
            amount: approvedAmount,
            amountOut: 0,
            destinationChainId: destinationChainId,
            routeKind: routeKind,
            status: RouteStatus.Executing,
            createdAt: uint64(block.timestamp),
            updatedAt: uint64(block.timestamp)
        });

        (address releasedToken, uint256 releasedAmount) = source.releaseApprovedClaimToRouter(questId, submissionId);
        require(releasedToken == fundingToken, "UNEXPECTED_ROUTER_ASSET");
        require(releasedAmount == approvedAmount, "UNEXPECTED_ROUTER_AMOUNT");

        uint256 payoutAmount = approvedAmount;

        if (routeKind == RouteKind.Swap || routeKind == RouteKind.SwapBridge) {
            payoutAmount = _executeSwap(routeKind, fundingToken, payoutToken, releasedAmount, swapRequest);
        }

        if (routeKind == RouteKind.Direct) {
            _safeTransfer(fundingToken, recipient, releasedAmount);
            payoutAmount = releasedAmount;
        } else if (routeKind == RouteKind.Swap) {
            _safeTransfer(payoutToken, recipient, payoutAmount);
        } else {
            address bridgeToken = routeKind == RouteKind.Bridge ? fundingToken : usdcToken;
            _executeBridge(recipient, destinationChainId, bridgeToken, payoutAmount, bridgeRequest);
        }

        ClaimRoute storage route = claimRoutes[routeId];
        route.amountOut = payoutAmount;
        route.status = RouteStatus.Completed;
        route.updatedAt = uint64(block.timestamp);

        emit ClaimRouteExecuted(
            routeId,
            questId,
            submissionId,
            recipient,
            fundingToken,
            payoutToken,
            approvedAmount,
            payoutAmount,
            destinationChainId,
            uint8(routeKind)
        );
    }

    function previewRoute(
        bytes32 questId,
        bytes32 submissionId,
        uint256 destinationChainId,
        address preferredPayoutToken
    ) external view returns (RouteKind routeKind, address fundingToken, uint256 amount) {
        IQuestRewardsEscrowRouterSource source = IQuestRewardsEscrowRouterSource(escrow);
        (
            bool approved,
            ,
            uint256 approvedAmount,
            uint64 deadline
        ) = source.claimApprovals(submissionId);

        require(approved, "CLAIM_NOT_APPROVED");
        require(block.timestamp <= deadline, "CLAIM_EXPIRED");

        fundingToken = source.getQuestFundingToken(questId);
        address payoutToken = preferredPayoutToken == address(0) ? fundingToken : preferredPayoutToken;
        routeKind = _classifyRoute(block.chainid, destinationChainId, fundingToken, payoutToken);
        amount = approvedAmount;
    }

    function _validateRouteExecution(
        RouteKind routeKind,
        address fundingToken,
        address payoutToken,
        SwapExecutionRequest calldata swapRequest,
        BridgeExecutionRequest calldata bridgeRequest
    ) internal view {
        bool requiresSwap = routeKind == RouteKind.Swap || routeKind == RouteKind.SwapBridge;
        bool requiresBridge = routeKind == RouteKind.Bridge || routeKind == RouteKind.SwapBridge;

        require(requiresSwap == swapRequest.enabled, requiresSwap ? "SWAP_REQUEST_REQUIRED" : "UNEXPECTED_SWAP_REQUEST");
        require(requiresBridge == bridgeRequest.enabled, requiresBridge ? "BRIDGE_REQUEST_REQUIRED" : "UNEXPECTED_BRIDGE_REQUEST");

        if (routeKind == RouteKind.Bridge) {
            require(fundingToken == usdcToken, "BRIDGE_REQUIRES_USDC");
        }

        if (routeKind == RouteKind.SwapBridge) {
            require(payoutToken == usdcToken, "SWAP_BRIDGE_REQUIRES_USDC");
        }
    }

    function _executeSwap(
        RouteKind routeKind,
        address fundingToken,
        address payoutToken,
        uint256 releasedAmount,
        SwapExecutionRequest calldata swapRequest
    ) internal returns (uint256 amountOut) {
        require(adapterContract != address(0), "ADAPTER_NOT_SET");
        require(swapRequest.tokenInAddress == fundingToken, "INVALID_SWAP_INPUT_TOKEN");
        require(swapRequest.inputAmount == releasedAmount, "INVALID_SWAP_INPUT_AMOUNT");
        require(swapRequest.signature.length > 0, "INVALID_SWAP_SIGNATURE");
        require(swapRequest.executeParams.deadline >= block.timestamp, "SWAP_EXECUTION_EXPIRED");

        address expectedOutputToken = routeKind == RouteKind.Swap ? payoutToken : usdcToken;
        require(swapRequest.expectedOutputToken == expectedOutputToken, "INVALID_SWAP_OUTPUT_TOKEN");
        require(swapRequest.minExpectedOutput > 0, "INVALID_SWAP_MIN_OUTPUT");

        for (uint256 i = 0; i < swapRequest.executeParams.tokens.length; i++) {
            require(swapRequest.executeParams.tokens[i].beneficiary == address(this), "INVALID_SWAP_BENEFICIARY");
        }

        uint256 outputBefore = IERC20RouterAsset(expectedOutputToken).balanceOf(address(this));

        _forceApprove(fundingToken, adapterContract, releasedAmount);

        IArcAdapterContract.TokenInput[] memory tokenInputs = new IArcAdapterContract.TokenInput[](1);
        tokenInputs[0] = IArcAdapterContract.TokenInput({
            permitType: IArcAdapterContract.PermitType.None,
            token: fundingToken,
            amount: releasedAmount,
            permitCalldata: ""
        });

        IArcAdapterContract(adapterContract).execute(
            swapRequest.executeParams,
            tokenInputs,
            swapRequest.signature
        );

        uint256 outputAfter = IERC20RouterAsset(expectedOutputToken).balanceOf(address(this));
        require(outputAfter > outputBefore, "SWAP_OUTPUT_NOT_RECEIVED");

        amountOut = outputAfter - outputBefore;
        require(amountOut >= swapRequest.minExpectedOutput, "INSUFFICIENT_SWAP_OUTPUT");
    }

    function _executeBridge(
        address recipient,
        uint256 destinationChainId,
        address bridgeToken,
        uint256 amount,
        BridgeExecutionRequest calldata bridgeRequest
    ) internal {
        require(bridgeContract != address(0), "BRIDGE_NOT_SET");
        require(bridgeToken == usdcToken, "BRIDGE_TOKEN_NOT_SUPPORTED");
        require(amount > 0, "INVALID_BRIDGE_AMOUNT");

        _forceApprove(bridgeToken, bridgeContract, amount);

        IArcBridgeContract.BridgeParams memory params = IArcBridgeContract.BridgeParams({
            amount: amount,
            maxFee: bridgeRequest.maxFee,
            fee: 0,
            mintRecipient: _addressToBytes32(recipient),
            destinationCaller: ZERO_BYTES32,
            burnToken: bridgeToken,
            feeRecipient: bridgeContract,
            destinationDomain: _resolveDestinationDomain(destinationChainId),
            minFinalityThreshold: bridgeRequest.minFinalityThreshold == 0
                ? DEFAULT_MIN_FINALITY_THRESHOLD
                : bridgeRequest.minFinalityThreshold
        });

        IArcBridgeContract(bridgeContract).bridgeWithPreapprovalAndHook(params, CCTP_FORWARD_HOOK_DATA);
    }

    function _classifyRoute(
        uint256 sourceChainId,
        uint256 destinationChainId,
        address fundingToken,
        address payoutToken
    ) internal pure returns (RouteKind) {
        bool sameChain = sourceChainId == destinationChainId;
        bool sameToken = fundingToken == payoutToken;

        if (sameChain && sameToken) {
            return RouteKind.Direct;
        }

        if (sameChain && !sameToken) {
            return RouteKind.Swap;
        }

        if (!sameChain && sameToken) {
            return RouteKind.Bridge;
        }

        return RouteKind.SwapBridge;
    }

    function _resolveDestinationDomain(uint256 destinationChainId) internal pure returns (uint32) {
        if (destinationChainId == 5_042_002) {
            return ARC_CCTP_DOMAIN;
        }
        if (destinationChainId == 84_532) {
            return BASE_SEPOLIA_CCTP_DOMAIN;
        }
        if (destinationChainId == 11_155_111) {
            return ETHEREUM_SEPOLIA_CCTP_DOMAIN;
        }
        revert("UNSUPPORTED_DESTINATION_CHAIN");
    }

    function _addressToBytes32(address account) internal pure returns (bytes32) {
        return bytes32(uint256(uint160(account)));
    }

    function _safeTransfer(address token, address recipient, uint256 amount) internal {
        require(IERC20RouterAsset(token).transfer(recipient, amount), "FINAL_TRANSFER_FAILED");
    }

    function _forceApprove(address token, address spender, uint256 amount) internal {
        require(IERC20RouterAsset(token).approve(spender, 0), "APPROVE_RESET_FAILED");
        require(IERC20RouterAsset(token).approve(spender, amount), "APPROVE_FAILED");
    }
}
