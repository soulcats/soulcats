// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {SoulCats} from "../src/SoulCats.sol";

/// @notice Deploys only SoulCats, pointed at an existing Bowl (set BOWL in the env).
contract DeploySoulCats is Script {
    function run() external {
        address safe = vm.envAddress("SAFE");
        address payable bowl = payable(vm.envAddress("BOWL"));
        address payable buildFund = payable(vm.envAddress("BUILD_FUND"));
        address revealer = vm.envAddress("REVEALER");
        bytes32 seedCommit = vm.envBytes32("SEED_COMMIT");
        string memory baseURI = vm.envString("BASE_URI");

        vm.startBroadcast();
        SoulCats soulcats = new SoulCats(safe, bowl, buildFund, revealer, seedCommit, baseURI);
        vm.stopBroadcast();

        console2.log("SoulCats:", address(soulcats));
        console2.log("Bowl: ", bowl);
        console2.log("Owner:", safe);
    }
}
