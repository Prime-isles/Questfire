// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract QuestFireRegistry {
    uint256 public constant MAX_SPACES_PER_IDENTITY = 100;
    uint8 public constant SPACE_PLAN_FREE = 0;
    uint8 public constant SPACE_PLAN_PRO = 1;
    uint8 public constant SPACE_ROLE_CREATOR = 0;

    struct Identity {
        uint256 id;
        address owner;
        string name;
        string bio;
        string imageUri;
        bool exists;
        bool deleted;
        bool blacklisted;
        uint64 createdAt;
        uint64 updatedAt;
    }

    struct Space {
        uint256 id;
        uint256 identityId;
        string name;
        string intro;
        string logoUri;
        string xUrl;
        uint256 categoryMask;
        string tokenInfo;
        uint8 plan;
        bool exists;
        bool deleted;
        uint64 createdAt;
        uint64 updatedAt;
    }

    struct SpaceMember {
        bool active;
        uint8 role;
        uint64 joinedAt;
    }

    address public owner;
    address public escrow;

    uint256 public nextIdentityId = 1;
    uint256 public nextSpaceId = 1;

    mapping(uint256 => Identity) public identities;
    mapping(address => uint256) public identityOfWallet;
    mapping(address => bool) public walletBlacklist;
    mapping(address => bool) public adminWhitelist;
    mapping(address => bool) public relayerWhitelist;

    mapping(uint256 => Space) public spaces;
    mapping(uint256 => uint256[]) private _spaceIdsByIdentity;
    mapping(uint256 => uint256[]) private _managedSpaceIdsByIdentity;
    mapping(uint256 => mapping(uint256 => uint256)) private _managedSpaceIndexPlusOne;
    mapping(uint256 => mapping(uint256 => SpaceMember)) public spaceMembership;
    mapping(uint256 => uint256[]) private _spaceMemberIds;
    mapping(uint256 => mapping(uint256 => uint256)) private _spaceMemberIndexPlusOne;

    event OwnerTransferred(address indexed previousOwner, address indexed newOwner);
    event EscrowUpdated(address indexed escrow);
    event AdminUpdated(address indexed admin, bool allowed);
    event RelayerUpdated(address indexed relayer, bool allowed);
    event WalletBlacklisted(address indexed wallet, bool blacklisted);
    event IdentityCreated(uint256 indexed identityId, address indexed owner);
    event IdentityUpdated(uint256 indexed identityId);
    event IdentityRenamed(uint256 indexed identityId, string newName);
    event IdentityDeleted(uint256 indexed identityId);
    event SpaceCreated(uint256 indexed spaceId, uint256 indexed creatorIdentityId);
    event SpaceUpdated(uint256 indexed spaceId);
    event SpaceDeleted(uint256 indexed spaceId);
    event SpaceMemberAdded(uint256 indexed spaceId, uint256 indexed identityId, uint8 role);
    event SpaceMemberRemoved(uint256 indexed spaceId, uint256 indexed identityId);
    event SpacePlanActivated(uint256 indexed spaceId, uint8 plan);
    event SpacePlanDowngraded(uint256 indexed spaceId, uint8 plan);

    modifier onlyOwner() {
        require(msg.sender == owner, "NOT_OWNER");
        _;
    }

    modifier onlyAdmin() {
        require(msg.sender == owner || adminWhitelist[msg.sender], "NOT_ADMIN");
        _;
    }

    modifier onlyRelayerOrAdmin() {
        require(msg.sender == owner || adminWhitelist[msg.sender] || relayerWhitelist[msg.sender], "NOT_RELAYER");
        _;
    }

    modifier onlyEscrow() {
        require(msg.sender == escrow, "NOT_ESCROW");
        _;
    }

    constructor(address initialOwner) {
        require(initialOwner != address(0), "INVALID_OWNER");
        owner = initialOwner;
        emit OwnerTransferred(address(0), initialOwner);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        require(newOwner != address(0), "INVALID_OWNER");
        emit OwnerTransferred(owner, newOwner);
        owner = newOwner;
    }

    function setEscrow(address newEscrow) external onlyOwner {
        require(newEscrow != address(0), "INVALID_ESCROW");
        escrow = newEscrow;
        emit EscrowUpdated(newEscrow);
    }

    function setAdmin(address admin, bool allowed) external onlyOwner {
        require(admin != address(0), "INVALID_ADMIN");
        adminWhitelist[admin] = allowed;
        emit AdminUpdated(admin, allowed);
    }

    function setRelayer(address relayer, bool allowed) external onlyAdmin {
        require(relayer != address(0), "INVALID_RELAYER");
        relayerWhitelist[relayer] = allowed;
        emit RelayerUpdated(relayer, allowed);
    }

    function blacklistWallet(address wallet, bool flagged) external onlyAdmin {
        require(wallet != address(0), "INVALID_WALLET");
        walletBlacklist[wallet] = flagged;

        uint256 identityId = identityOfWallet[wallet];
        if (identityId != 0 && identities[identityId].exists) {
            identities[identityId].blacklisted = flagged;
            identities[identityId].updatedAt = uint64(block.timestamp);
        }

        emit WalletBlacklisted(wallet, flagged);
    }

    function createIdentity(
        string calldata name,
        string calldata bio,
        string calldata imageUri
    ) external returns (uint256) {
        return _createIdentity(msg.sender, name, bio, imageUri);
    }

    function createIdentityFor(
        address wallet,
        string calldata name,
        string calldata bio,
        string calldata imageUri
    ) external onlyRelayerOrAdmin returns (uint256) {
        require(wallet != address(0), "INVALID_WALLET");
        return _createIdentity(wallet, name, bio, imageUri);
    }

    function updateIdentity(
        uint256 identityId,
        string calldata name,
        string calldata bio,
        string calldata imageUri
    ) external {
        Identity storage identity = identities[identityId];
        _requireIdentityEditable(identity, msg.sender);

        identity.name = name;
        identity.bio = bio;
        identity.imageUri = imageUri;
        identity.updatedAt = uint64(block.timestamp);

        emit IdentityUpdated(identityId);
    }

    function renameIdentity(uint256 identityId, string calldata newName) external {
        Identity storage identity = identities[identityId];
        _requireIdentityEditable(identity, msg.sender);

        identity.name = newName;
        identity.updatedAt = uint64(block.timestamp);

        emit IdentityRenamed(identityId, newName);
    }

    function deleteIdentity(uint256 identityId) external {
        Identity storage identity = identities[identityId];
        require(identity.exists && !identity.deleted, "IDENTITY_NOT_FOUND");
        require(msg.sender == identity.owner || msg.sender == owner || adminWhitelist[msg.sender], "NOT_AUTHORIZED");

        identity.deleted = true;
        identity.updatedAt = uint64(block.timestamp);

        emit IdentityDeleted(identityId);
    }

    function createSpace(
        uint256 creatorIdentityId,
        string calldata name,
        string calldata intro,
        string calldata logoUri,
        string calldata xUrl,
        uint256 categoryMask,
        string calldata tokenInfo,
        uint8 plan
    ) external returns (uint256) {
        return _createSpace(
            creatorIdentityId,
            name,
            intro,
            logoUri,
            xUrl,
            categoryMask,
            tokenInfo,
            plan,
            msg.sender,
            false
        );
    }

    function createSpaceFor(
        uint256 creatorIdentityId,
        string calldata name,
        string calldata intro,
        string calldata logoUri,
        string calldata xUrl,
        uint256 categoryMask,
        string calldata tokenInfo,
        uint8 plan
    ) external onlyRelayerOrAdmin returns (uint256) {
        return _createSpace(
            creatorIdentityId,
            name,
            intro,
            logoUri,
            xUrl,
            categoryMask,
            tokenInfo,
            plan,
            msg.sender,
            true
        );
    }

    function updateSpace(
        uint256 spaceId,
        string calldata name,
        string calldata intro,
        string calldata logoUri,
        string calldata xUrl,
        uint256 categoryMask,
        string calldata tokenInfo
    ) external {
        Space storage space = spaces[spaceId];
        require(space.exists && !space.deleted, "SPACE_NOT_FOUND");
        require(_canManageSpace(spaceId, msg.sender), "NOT_AUTHORIZED");

        space.name = name;
        space.intro = intro;
        space.logoUri = logoUri;
        space.xUrl = xUrl;
        space.categoryMask = categoryMask;
        space.tokenInfo = tokenInfo;
        space.updatedAt = uint64(block.timestamp);

        emit SpaceUpdated(spaceId);
    }

    function deleteSpace(uint256 spaceId) external {
        Space storage space = spaces[spaceId];
        require(space.exists && !space.deleted, "SPACE_NOT_FOUND");
        require(msg.sender == identities[space.identityId].owner || msg.sender == owner || adminWhitelist[msg.sender], "NOT_AUTHORIZED");

        space.deleted = true;
        space.updatedAt = uint64(block.timestamp);

        emit SpaceDeleted(spaceId);
    }

    function addSpaceMember(uint256 spaceId, uint256 identityId, uint8 role) external {
        Space storage space = spaces[spaceId];
        require(space.exists && !space.deleted, "SPACE_NOT_FOUND");
        require(_canManageSpace(spaceId, msg.sender), "NOT_AUTHORIZED");
        require(_identityIsActive(identityId), "INVALID_IDENTITY");

        _addSpaceMember(spaceId, identityId, role);
    }

    function addSpaceMemberFor(uint256 spaceId, uint256 identityId, uint8 role) external onlyRelayerOrAdmin {
        Space storage space = spaces[spaceId];
        require(space.exists && !space.deleted, "SPACE_NOT_FOUND");
        require(_identityIsActive(identityId), "INVALID_IDENTITY");

        _addSpaceMember(spaceId, identityId, role);
    }

    function removeSpaceMember(uint256 spaceId, uint256 identityId) external {
        Space storage space = spaces[spaceId];
        require(space.exists && !space.deleted, "SPACE_NOT_FOUND");
        require(_canManageSpace(spaceId, msg.sender), "NOT_AUTHORIZED");
        require(identityId != space.identityId, "CANNOT_REMOVE_CREATOR");

        _removeSpaceMember(spaceId, identityId);
    }

    function activateSpacePlan(uint256 spaceId, uint8 plan) external onlyEscrow {
        Space storage space = spaces[spaceId];
        require(space.exists && !space.deleted, "SPACE_NOT_FOUND");
        require(plan == SPACE_PLAN_PRO, "INVALID_PLAN");
        require(plan > space.plan, "PLAN_NOT_UPGRADABLE");

        space.plan = plan;
        space.updatedAt = uint64(block.timestamp);

        emit SpacePlanActivated(spaceId, plan);
    }

    function downgradeSpacePlan(uint256 spaceId, uint8 plan) external onlyEscrow {
        Space storage space = spaces[spaceId];
        require(space.exists && !space.deleted, "SPACE_NOT_FOUND");
        require(plan == SPACE_PLAN_FREE, "INVALID_PLAN");
        require(space.plan > plan, "PLAN_NOT_DOWNGRADABLE");

        space.plan = plan;
        space.updatedAt = uint64(block.timestamp);

        emit SpacePlanDowngraded(spaceId, plan);
    }

    function isIdentityOwner(uint256 identityId, address wallet) external view returns (bool) {
        Identity storage identity = identities[identityId];
        return identity.exists && !identity.deleted && !identity.blacklisted && identity.owner == wallet;
    }

    function canManageSpace(uint256 spaceId, uint256 identityId) external view returns (bool) {
        if (!_identityIsActive(identityId)) {
            return false;
        }
        SpaceMember storage member = spaceMembership[spaceId][identityId];
        return member.active;
    }

    function isAdmin(address wallet) external view returns (bool) {
        return wallet == owner || adminWhitelist[wallet];
    }

    function isRelayer(address wallet) external view returns (bool) {
        return relayerWhitelist[wallet];
    }

    function isBlacklisted(address wallet) external view returns (bool) {
        return walletBlacklist[wallet];
    }

    function getSpaceIdsByIdentity(uint256 identityId) external view returns (uint256[] memory) {
        return _spaceIdsByIdentity[identityId];
    }

    function getManagedSpaceIdsByIdentity(uint256 identityId) external view returns (uint256[] memory) {
        return _managedSpaceIdsByIdentity[identityId];
    }

    function getSpaceMemberIds(uint256 spaceId) external view returns (uint256[] memory) {
        return _spaceMemberIds[spaceId];
    }

    function _createIdentity(
        address wallet,
        string calldata name,
        string calldata bio,
        string calldata imageUri
    ) internal returns (uint256) {
        require(!walletBlacklist[wallet], "WALLET_BLACKLISTED");
        require(identityOfWallet[wallet] == 0, "IDENTITY_EXISTS");

        uint256 identityId = nextIdentityId++;
        identities[identityId] = Identity({
            id: identityId,
            owner: wallet,
            name: name,
            bio: bio,
            imageUri: imageUri,
            exists: true,
            deleted: false,
            blacklisted: false,
            createdAt: uint64(block.timestamp),
            updatedAt: uint64(block.timestamp)
        });
        identityOfWallet[wallet] = identityId;

        emit IdentityCreated(identityId, wallet);
        return identityId;
    }

    function _createSpace(
        uint256 creatorIdentityId,
        string calldata name,
        string calldata intro,
        string calldata logoUri,
        string calldata xUrl,
        uint256 categoryMask,
        string calldata tokenInfo,
        uint8 plan,
        address actor,
        bool allowRelayer
    ) internal returns (uint256) {
        Identity storage identity = identities[creatorIdentityId];
        if (allowRelayer) {
            _requireIdentityActive(identity);
        } else {
            _requireIdentityEditable(identity, actor);
        }
        require(plan == SPACE_PLAN_FREE, "SPACE_PLAN_REQUIRES_ESCROW");
        require(_spaceIdsByIdentity[creatorIdentityId].length < MAX_SPACES_PER_IDENTITY, "SPACE_LIMIT_REACHED");

        uint256 spaceId = nextSpaceId++;
        spaces[spaceId] = Space({
            id: spaceId,
            identityId: creatorIdentityId,
            name: name,
            intro: intro,
            logoUri: logoUri,
            xUrl: xUrl,
            categoryMask: categoryMask,
            tokenInfo: tokenInfo,
            plan: plan,
            exists: true,
            deleted: false,
            createdAt: uint64(block.timestamp),
            updatedAt: uint64(block.timestamp)
        });
        _spaceIdsByIdentity[creatorIdentityId].push(spaceId);
        _addSpaceMember(spaceId, creatorIdentityId, SPACE_ROLE_CREATOR);

        emit SpaceCreated(spaceId, creatorIdentityId);
        return spaceId;
    }

    function _addSpaceMember(uint256 spaceId, uint256 identityId, uint8 role) internal {
        SpaceMember storage member = spaceMembership[spaceId][identityId];
        require(!member.active, "MEMBER_EXISTS");

        spaceMembership[spaceId][identityId] = SpaceMember({
            active: true,
            role: role,
            joinedAt: uint64(block.timestamp)
        });

        _spaceMemberIds[spaceId].push(identityId);
        _spaceMemberIndexPlusOne[spaceId][identityId] = _spaceMemberIds[spaceId].length;
        _managedSpaceIdsByIdentity[identityId].push(spaceId);
        _managedSpaceIndexPlusOne[identityId][spaceId] = _managedSpaceIdsByIdentity[identityId].length;

        emit SpaceMemberAdded(spaceId, identityId, role);
    }

    function _removeSpaceMember(uint256 spaceId, uint256 identityId) internal {
        require(spaceMembership[spaceId][identityId].active, "MEMBER_NOT_FOUND");

        uint256 removeIndex = _spaceMemberIndexPlusOne[spaceId][identityId];
        require(removeIndex != 0, "MEMBER_NOT_INDEXED");

        uint256 lastIndex = _spaceMemberIds[spaceId].length;
        if (removeIndex != lastIndex) {
            uint256 lastIdentityId = _spaceMemberIds[spaceId][lastIndex - 1];
            _spaceMemberIds[spaceId][removeIndex - 1] = lastIdentityId;
            _spaceMemberIndexPlusOne[spaceId][lastIdentityId] = removeIndex;
        }

        _spaceMemberIds[spaceId].pop();
        delete _spaceMemberIndexPlusOne[spaceId][identityId];
        delete spaceMembership[spaceId][identityId];
        _removeManagedSpace(identityId, spaceId);

        emit SpaceMemberRemoved(spaceId, identityId);
    }

    function _removeManagedSpace(uint256 identityId, uint256 spaceId) internal {
        uint256 removeIndex = _managedSpaceIndexPlusOne[identityId][spaceId];
        require(removeIndex != 0, "SPACE_NOT_MANAGED");

        uint256 lastIndex = _managedSpaceIdsByIdentity[identityId].length;
        if (removeIndex != lastIndex) {
            uint256 lastSpaceId = _managedSpaceIdsByIdentity[identityId][lastIndex - 1];
            _managedSpaceIdsByIdentity[identityId][removeIndex - 1] = lastSpaceId;
            _managedSpaceIndexPlusOne[identityId][lastSpaceId] = removeIndex;
        }

        _managedSpaceIdsByIdentity[identityId].pop();
        delete _managedSpaceIndexPlusOne[identityId][spaceId];
    }

    function _requireIdentityEditable(Identity storage identity, address actor) internal view {
        _requireIdentityActive(identity);
        require(identity.owner == actor, "NOT_IDENTITY_OWNER");
    }

    function _requireIdentityActive(Identity storage identity) internal view {
        require(identity.exists && !identity.deleted, "IDENTITY_NOT_FOUND");
        require(!identity.blacklisted && !walletBlacklist[identity.owner], "IDENTITY_BLACKLISTED");
    }

    function _identityIsActive(uint256 identityId) internal view returns (bool) {
        Identity storage identity = identities[identityId];
        return identity.exists && !identity.deleted && !identity.blacklisted && !walletBlacklist[identity.owner];
    }

    function _canManageSpace(uint256 spaceId, address actor) internal view returns (bool) {
        Space storage space = spaces[spaceId];
        if (!space.exists || space.deleted) {
            return false;
        }

        uint256 identityId = identityOfWallet[actor];
        if (!_identityIsActive(identityId)) {
            return false;
        }

        SpaceMember storage member = spaceMembership[spaceId][identityId];
        return member.active;
    }
}
