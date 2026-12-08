// A practice chain that runs in the browser, for the hosted demo.
// It runs the compiled contracts on the EthereumJS EVM. It answers only the RPC calls that this app makes.
// There are no signatures, gas fees or blocks to mine. Use it for play money only.
import { createEVM } from "@ethereumjs/evm";
import { bytesToHex, createAddressFromString, hexToBytes } from "@ethereumjs/util";
import { decodeErrorResult, encodeDeployData, encodeFunctionData, keccak256, numberToHex, parseEventLogs, toBytes } from "viem";
import contracts from "./contracts.json" with { type: "json" };

const FARMER = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const LENDERS = [
  "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
  "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
  "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
];

export async function createBrowserChain() {
  const evm = await createEVM();
  const logs = [];
  const receipts = new Map();
  let height = 0;
  let offset = 0; // Seconds added to the clock to pass a deadline.
  let nextTime = null;
  let queue = Promise.resolve();

  const now = () => Math.floor(Date.now() / 1000) + offset;

  async function execute({ from, to, data }) {
    const result = await evm.runCall({
      caller: createAddressFromString(from ?? FARMER),
      to: to ? createAddressFromString(to) : undefined,
      data: hexToBytes(data ?? "0x"),
      gasLimit: 15_000_000n,
      block: {
        header: {
          number: BigInt(height + 1),
          timestamp: BigInt(now()),
          coinbase: createAddressFromString("0x0000000000000000000000000000000000000000"),
          difficulty: 0n,
          prevRandao: new Uint8Array(32),
          gasLimit: 30_000_000n,
          baseFeePerGas: 0n,
          getBlobGasPrice: () => 0n,
        },
      },
    });
    const failure = result.execResult.exceptionError;
    if (failure) throw new Error(`The contract rejected this: ${reason(result.execResult.returnValue) ?? failure.error}`);
    return result;
  }

  function reason(returned) {
    try {
      return decodeErrorResult({ abi: contracts.loan.abi, data: bytesToHex(returned) }).errorName;
    } catch {
      return null;
    }
  }

  async function transact(call) {
    const result = await execute(call);
    height += 1;
    const hash = keccak256(toBytes(`tx-${height}`));
    const added = (result.execResult.logs ?? []).map(([address, topics, data], index) => ({
      address: bytesToHex(address),
      topics: topics.map((topic) => bytesToHex(topic)),
      data: bytesToHex(data),
      blockNumber: numberToHex(height),
      blockHash: keccak256(toBytes(`block-${height}`)),
      transactionHash: hash,
      transactionIndex: "0x0",
      logIndex: numberToHex(index),
      removed: false,
    }));
    logs.push(...added);
    receipts.set(hash, {
      transactionHash: hash,
      blockNumber: numberToHex(height),
      status: "0x1",
      contractAddress: result.createdAddress?.toString() ?? null,
      logs: added,
    });
    return hash;
  }

  async function handle(method, params = []) {
    switch (method) {
      case "eth_chainId":
        return "0x7a69";
      case "eth_blockNumber":
        return numberToHex(height);
      case "eth_getBlockByNumber":
        return {
          number: numberToHex(height),
          hash: keccak256(toBytes(`block-${height}`)),
          timestamp: numberToHex(now()),
          transactions: [],
        };
      case "eth_call": {
        // A read must not change state.
        await evm.journal.checkpoint();
        try {
          return bytesToHex((await execute(params[0])).execResult.returnValue);
        } finally {
          await evm.journal.revert();
        }
      }
      case "eth_sendTransaction":
        return transact(params[0]);
      case "eth_getTransactionReceipt":
        return receipts.get(params[0]) ?? null;
      case "eth_getLogs": {
        const { address, topics = [] } = params[0];
        return logs.filter(
          (log) =>
            (!address || log.address.toLowerCase() === address.toLowerCase()) &&
            topics.every((topic, i) => topic === null || [topic].flat().includes(log.topics[i])),
        );
      }
      case "evm_setNextBlockTimestamp":
        nextTime = Number(params[0]);
        return null;
      case "evm_mine":
        if (nextTime !== null) offset += nextTime - now();
        nextTime = null;
        height += 1;
        return null;
      default:
        throw new Error(`The browser chain does not support ${method}.`);
    }
  }

  // Run one request at a time. A read that overlaps a write would undo the write.
  function request({ method, params }) {
    const result = queue.then(() => handle(method, params));
    queue = result.catch(() => {});
    return result;
  }

  const create = async (contract) => {
    const hash = await transact({ data: encodeDeployData({ abi: contract.abi, bytecode: contract.bytecode }) });
    return receipts.get(hash).contractAddress;
  };
  const call = (to, abi, functionName, args) => transact({ to, data: encodeFunctionData({ abi, functionName, args }) });

  // The same loan as contracts/script/DeployDemo.s.sol.
  const usdc = await create(contracts.usdc);
  const loan = await create(contracts.loan);
  const opened = await call(loan, contracts.loan.abi, "open", [
    usdc,
    100_000_000n,
    800n,
    200n,
    105_000_000n,
    120_000_000n,
    BigInt(now() + 30 * 86400),
    BigInt(now() + 365 * 86400),
    keccak256(toBytes("LOAN-0001 demo agreement v1")),
    "Rent land and buy seed",
  ]);
  for (const lender of LENDERS) await call(usdc, contracts.usdc.abi, "mint", [lender, 2_000_000_000_000n]);
  const [{ args }] = parseEventLogs({ abi: contracts.loan.abi, logs: receipts.get(opened).logs });

  return { request, deployment: { usdc, loan, id: args.id } };
}
