// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract QuestFireRegistry {
    uint256 public constant MAX_SPACES_PER_IDENTITY = 100;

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
        bytes32 categoryHash;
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

    struct Subscription {
        uint8 plan;
        uint64 startedAt;
        uint64 expiresAt;
        bool active;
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
    mapping(uint256 => mapping(uint256 => SpaceMember)) public spaceMembership;
    mapping(uint256 => Subscription) public subscriptionsBySpace;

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
    event SubscriptionActivated(uint256 indexed spaceId, uint8 plan, uint64 expiresAt);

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
        bytes32 categoryHash,
        string calldata tokenInfo,
        uint8 plan
    ) external returns (uint256) {
        Identity storage identity = identities[creatorIdentityId];
        _requireIdentityEditable(identity, msg.sender);
        require(_spaceIdsByIdentity[creatorIdentityId].length < MAX_SPACES_PER_IDENTITY, "SPACE_LIMIT_REACHED");

        uint256 spaceId = nextSpaceId++;
        spaces[spaceId] = Space({
            id: spaceId,
            identityId: creatorIdentityId,
            name: name,
            intro: intro,
            logoUri: logoUri,
            xUrl: xUrl,
            categoryHash: categoryHash,
            tokenInfo: tokenInfo,
            plan: plan,
            exists: true,
            deleted: false,
            createdAt: uint64(block.timestamp),
            updatedAt: uint64(block.timestamp)
        });
        _spaceIdsByIdentity[creatorIdentityId].push(spaceId);
        spaceMembership[spaceId][creatorIdentityId] = SpaceMember({
            active: true,
            role: 0,
            joinedAt: uint64(block.timestamp)
        });

        emit SpaceCreated(spaceId, creatorIdentityId);
        return spaceId;
    }

    function updateSpace(
        uint256 spaceId,
        string calldata name,
        string calldata intro,
        string calldata logoUri,
        string calldata xUrl,
        bytes32 categoryHash,
        string calldata tokenInfo
    ) external {
        Space storage space = spaces[spaceId];
        require(space.exists && !space.deleted, "SPACE_NOT_FOUND");
        require(_canManageSpace(spaceId, msg.sender), "NOT_AUTHORIZED");

        space.name = name;
        space.intro = intro;
        space.logoUri = logoUri;
        space.xUrl = xUrl;
        space.categoryHash = categoryHash;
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

        spaceMembership[spaceId][identityId] = SpaceMember({
            active: true,
            role: role,
            joinedAt: uint64(block.timestamp)
        });

        emit SpaceMemberAdded(spaceId, identityId, role);
    }

    function removeSpaceMember(uint256 spaceId, uint256 identityId) external {
        Space storage space = spaces[spaceId];
        require(space.exists && !space.deleted, "SPACE_NOT_FOUND");
        require(_canManageSpace(spaceId, msg.sender), "NOT_AUTHORIZED");
        require(identityId != space.identityId, "CANNOT_REMOVE_CREATOR");

        delete spaceMembership[spaceId][identityId];
        emit SpaceMemberRemoved(spaceId, identityId);
    }

    function activateSubscription(uint256 spaceId, uint8 plan, uint64 expiresAt) external onlyEscrow {
        Space storage space = spaces[spaceId];
        require(space.exists && !space.deleted, "SPACE_NOT_FOUND");

        subscriptionsBySpace[spaceId] = Subscription({
            plan: plan,
            startedAt: uint64(block.timestamp),
            expiresAt: expiresAt,
            active: true
        });
        space.plan = plan;
        space.updatedAt = uint64(block.timestamp);

        emit SubscriptionActivated(spaceId, plan, expiresAt);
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

    function _requireIdentityEditable(Identity storage identity, address actor) internal view {
        require(identity.exists && !identity.deleted, "IDENTITY_NOT_FOUND");
        require(!identity.blacklisted && !walletBlacklist[identity.owner], "IDENTITY_BLACKLISTED");
        require(identity.owner == actor, "NOT_IDENTITY_OWNER");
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
