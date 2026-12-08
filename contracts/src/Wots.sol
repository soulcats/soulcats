// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title Wots
/// @notice Winternitz one-time signatures (w = 16, 67 chains) over keccak256.
/// @dev Byte-for-byte twin of app/public/pq.js. Security rests only on keccak256 preimage
///      resistance, about 128 bits against Grover, so a quantum computer that can forge ECDSA
///      still can't produce a valid signature. Every key is single use: the tag mixes in a nonce
///      the contract bumps after each signature, so each (cat, nonce) has its own key.
///
///      step(i, j, x) = keccak256(tag ‖ uint8 i ‖ uint8 j ‖ x)      66 bytes
///      pk            = keccak256(end_0 ‖ … ‖ end_66)
library Wots {
    uint256 internal constant W = 16;
    uint256 internal constant LEN1 = 64;
    uint256 internal constant LEN = 67;
    bytes32 internal constant DOMAIN = keccak256("SOULCATS-PQ-v1");

    function keyTag(uint256 chainId, address target, uint256 tokenId, uint256 nonce) internal pure returns (bytes32) {
        return keccak256(abi.encode(chainId, target, tokenId, nonce));
    }

    function digest(
        uint256 chainId,
        address target,
        uint256 tokenId,
        uint256 nonce,
        uint8 action,
        address to,
        bytes32 nextPk
    ) internal pure returns (bytes32) {
        return keccak256(abi.encode(DOMAIN, chainId, target, tokenId, nonce, action, to, nextPk));
    }

    /// @notice 64 base-16 digits of m (high nibble first), then a 3-digit checksum of (15 - d).
    function digits(bytes32 m) internal pure returns (uint8[67] memory d) {
        uint256 csum;
        for (uint256 k; k < LEN1; ++k) {
            uint8 b = uint8(m[k >> 1]);
            uint8 v = (k & 1) == 0 ? b >> 4 : b & 15;
            d[k] = v;
            csum += 15 - v;
        }
        d[64] = uint8((csum >> 8) & 15);
        d[65] = uint8((csum >> 4) & 15);
        d[66] = uint8(csum & 15);
    }

    /// @notice The public key a signature implies. Valid iff it equals the stored key.
    function recover(bytes32 tag, bytes32 m, bytes32[67] calldata sig) internal pure returns (bytes32 pk) {
        uint8[67] memory d = digits(m);
        bytes memory ends = new bytes(LEN * 32);
        uint256 buf;
        assembly ("memory-safe") {
            buf := mload(0x40)
            mstore(0x40, add(buf, 0x60))
            mstore(buf, tag)
        }
        for (uint256 i; i < LEN; ++i) {
            bytes32 x = sig[i];
            for (uint256 j = d[i]; j < W - 1; ++j) {
                assembly ("memory-safe") {
                    mstore8(add(buf, 32), i)
                    mstore8(add(buf, 33), j)
                    mstore(add(buf, 34), x)
                    x := keccak256(buf, 66)
                }
            }
            assembly ("memory-safe") {
                mstore(add(add(ends, 32), mul(i, 32)), x)
            }
        }
        pk = keccak256(ends);
    }
}
