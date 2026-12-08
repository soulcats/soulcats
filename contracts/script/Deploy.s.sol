// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {Bowl} from "../src/Bowl.sol";
import {SoulCats} from "../src/SoulCats.sol";

/// @notice Deploys the Bowl, then SoulCats pointing at it. Both are owned by the Safe from birth,
///         so the deployer wallet holds no control afterwards.
contract Deploy is Script {
    function run() external {
        address safe = vm.envAddress("SAFE");
        address payable buildFund = payable(vm.envAddress("BUILD_FUND"));
        address keeper = vm.envAddress("KEEPER");
        address payable computeWallet = payable(vm.envAddress("COMPUTE_WALLET"));
        address revealer = vm.envAddress("REVEALER");
        bytes32 seedCommit = vm.envBytes32("SEED_COMMIT");
        string memory baseURI = vm.envString("BASE_URI");
        uint256 maxEpochBps = vm.envOr("MAX_EPOCH_BPS", uint256(500));

        vm.startBroadcast();
        Bowl bowl = new Bowl(safe, keeper, computeWallet, maxEpochBps);
        SoulCats soulcats = new SoulCats(safe, payable(address(bowl)), buildFund, revealer, seedCommit, baseURI);
        vm.stopBroadcast();

        console2.log("Bowl:  ", address(bowl));
        console2.log("SoulCats:", address(soulcats));
        console2.log("Owner (Safe):", safe);
    }
}
