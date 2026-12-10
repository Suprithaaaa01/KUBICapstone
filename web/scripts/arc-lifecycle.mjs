// Runs one whole loan on a chain: deploy, fund, repay, close, claim, then check the books.
// The farmer wallet plays the farmer and pays the lender's stake. The lender is a new wallet made here.
// The loan is the demo loan at 1/10,000 scale: units of $0.01, $10 borrowed, $10.80 owed.
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  erc20Abi,
  formatUnits,
  http,
  keccak256,
  maxUint256,
  parseEventLogs,
  toBytes,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import contracts from "../lib/contracts.json" with { type: "json" };

const UNIT = 10_000n; // $0.01
const FIRST_UNITS = 800n;
const SECOND_UNITS = 200n;
const PRINCIPAL = (FIRST_UNITS + SECOND_UNITS) * UNIT; // $10
const RECEIPTS = [
  ["harvest-1", 6_000_000n], // $6.00
  ["harvest-2", 3_000_000n], // $3.00
];
const COLLECTED = RECEIPTS.reduce((sum, [, amount]) => sum + amount, 0n); // $9.00, the $90,000 case
const LENDER_GAS = 400_000n; // $0.40 for the lender's gas
const MIN_FARMER_BALANCE = PRINCIPAL + LENDER_GAS + 600_000n; // The farmer gets the principal back at funding.
const SWEEP_RESERVE = 20_000n; // $0.02 left for the sweep fee.
const loanAbi = contracts.loan.abi;

export const usd = (base) => `$${formatUnits(base, 6)}`;

export async function walkthrough({ chainId, name, rpc, explorer, usdc, farmerKey, log = console.log, onNewLender = async () => {} }) {
  const chain = defineChain({
    id: chainId,
    name,
    nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 },
    rpcUrls: { default: { http: [rpc] } },
  });
  const transport = http(rpc, { retryCount: 6, retryDelay: 400 });
  const reader = createPublicClient({ chain, transport, pollingInterval: 500 });
  const farmer = privateKeyToAccount(farmerKey);
  const lender = privateKeyToAccount(generatePrivateKey());
  // Arc drops transactions that offer less than 20 gwei.
  const fees = { maxFeePerGas: 40_000_000_000n, maxPriorityFeePerGas: 1n };

  if ((await reader.getChainId()) !== chainId) throw new Error(`The RPC at ${rpc} is not chain ${chainId}.`);
  const balance = (who) => reader.readContract({ address: usdc, abi: erc20Abi, functionName: "balanceOf", args: [who] });
  const have = await balance(farmer.address);
  if (have < MIN_FARMER_BALANCE) {
    throw new Error(
      `The farmer wallet ${farmer.address} has ${usd(have)}. It needs at least ${usd(MIN_FARMER_BALANCE)}. Get test USDC at https://faucet.circle.com and run this again.`,
    );
  }

  await onNewLender(lender.address); // For tests on chains that do not pay gas in USDC.
  let step = 0;
  async function send(label, account, request) {
    const hash = await createWalletClient({ account, chain, transport }).writeContract({ ...request, ...fees });
    const receipt = await reader.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error(`${label} failed: ${explorer}/tx/${hash}`);
    step += 1;
    log(`${String(step).padStart(2)}. ${label}\n    ${explorer}/tx/${hash}`);
    return receipt;
  }
  const loanCall = (loan, functionName, args) => ({ address: loan, abi: loanAbi, functionName, args });
  const tokenCall = (functionName, args) => ({ address: usdc, abi: erc20Abi, functionName, args });

  log(`Farmer wallet  ${farmer.address}  (${usd(have)})`);
  log(`Lender wallet  ${lender.address}  (new, for this run only)\n`);

  // 1. The farmer deploys the contract and opens the loan.
  const block = await reader.getBlock();
  const deploy = createWalletClient({ account: farmer, chain, transport });
  const deployHash = await deploy.deployContract({ abi: loanAbi, bytecode: contracts.loan.bytecode, ...fees });
  const deployed = await reader.waitForTransactionReceipt({ hash: deployHash });
  const loan = deployed.contractAddress;
  step += 1;
  log(`${String(step).padStart(2)}. Deploy the contract at ${loan}\n    ${explorer}/tx/${deployHash}`);
  const opened = await send("Farmer opens the loan", farmer, {
    address: loan,
    abi: loanAbi,
    functionName: "open",
    args: [
      usdc,
      UNIT,
      FIRST_UNITS,
      SECOND_UNITS,
      UNIT * 105n / 100n,
      UNIT * 120n / 100n,
      block.timestamp + 30n * 86400n,
      block.timestamp + 365n * 86400n,
      keccak256(toBytes("LOAN-0001 demo agreement v1")),
      "Rent land and buy seed",
    ],
  });
  const [{ args: { id } }] = parseEventLogs({ abi: loanAbi, logs: opened.logs, eventName: "LoanOpened" });

  // 2. The lender gets its stake, then fills both classes. That releases the principal to the farmer.
  await send("Farmer sends the lender its stake", farmer, tokenCall("transfer", [lender.address, PRINCIPAL + LENDER_GAS]));
  await send("Lender approves the contract", lender, tokenCall("approve", [loan, maxUint256]));
  const before = await balance(farmer.address);
  await send(`Lender reserves ${FIRST_UNITS} paid-first units`, lender, loanCall(loan, "fund", [id, true, FIRST_UNITS, "arc"]));
  await send(`Lender reserves ${SECOND_UNITS} paid-second units`, lender, loanCall(loan, "fund", [id, false, SECOND_UNITS, "arc"]));
  const [phase] = await reader.readContract(loanCall(loan, "state", [id]));
  const released = (await balance(farmer.address)) - before;
  check(phase === 1 && released === PRINCIPAL, `Both classes full: the loan is funded and the farmer received ${usd(released)}`, log);

  // 3. The farmer repays two receipts. A repeated receipt id must fail.
  await send("Farmer approves the contract", farmer, tokenCall("approve", [loan, maxUint256]));
  const [[firstId, firstAmount], [secondId, secondAmount]] = RECEIPTS;
  await send(`Receipt ${firstId}: ${usd(firstAmount)}`, farmer, loanCall(loan, "repay", [id, keccak256(toBytes(firstId)), firstAmount]));
  let rejected = "";
  try {
    await reader.simulateContract({ account: farmer, ...loanCall(loan, "repay", [id, keccak256(toBytes(firstId)), 1n]) });
  } catch (error) {
    rejected = error.walk?.((e) => e?.data?.errorName)?.data?.errorName ?? "";
  }
  check(rejected === "DuplicatePayment", "A repeated receipt id is rejected", log);
  await send(`Receipt ${secondId}: ${usd(secondAmount)}`, farmer, loanCall(loan, "repay", [id, keccak256(toBytes(secondId)), secondAmount]));

  // 4. The farmer closes the loan and the lender claims once.
  await send("Farmer closes the loan", farmer, loanCall(loan, "settle", [id]));
  const claimReceipt = await send("Lender claims", lender, loanCall(loan, "claim", [id]));
  // Read the amount from the event. On Arc, USDC also pays gas, so a balance change includes the fee.
  const [{ args: { amount: paid } }] = parseEventLogs({ abi: loanAbi, logs: claimReceipt.logs, eventName: "Claimed" });
  const firstShare = FIRST_UNITS * UNIT * 105n / 100n;
  check(paid === COLLECTED, `The lender was paid ${usd(paid)}: paid first ${usd(firstShare)}, paid second ${usd(COLLECTED - firstShare)}`, log);

  // 5. The audit identities from the project doc.
  const [deposited, disbursed, refunded, held, gross, accepted, returned, claimed] = await reader.readContract(loanCall(loan, "books", [id]));
  check(deposited === disbursed + refunded + held, `Deposits ${usd(deposited)} = disbursed ${usd(disbursed)} + refunded ${usd(refunded)} + held ${usd(held)}`, log);
  check(gross === claimed + returned + (accepted - claimed), `Collected ${usd(gross)} = distributed ${usd(claimed)} + returned ${usd(returned)} + held ${usd(accepted - claimed)}`, log);
  check((await balance(loan)) === 0n, "The contract holds no cash", log);

  // 6. The lender sends what is left back to the farmer wallet, so the next run is cheap.
  const left = await balance(lender.address);
  if (left > SWEEP_RESERVE) {
    try {
      await send("Lender returns the leftover test USDC", lender, tokenCall("transfer", [farmer.address, left - SWEEP_RESERVE]));
    } catch {
      log(`    Could not return ${usd(left)} from ${lender.address}. It is test money.`);
    }
  }
  log(`\nDone. Loan contract: ${explorer}/address/${loan}`);
  return { loan, id: Number(id) };
}

function check(ok, message, log) {
  if (!ok) throw new Error(`Check failed: ${message}`);
  log(`    ok  ${message}`);
}
