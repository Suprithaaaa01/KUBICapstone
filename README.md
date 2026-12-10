# Root Capital

Play-money demo for the KUBI capstone. A grower asks for $100,000 to rent land and buy seed. The community funds that one loan in $100 units. The grower keeps the land and the equipment. Lenders choose who is paid first. After harvest, one set of receipts is split with the rule they saw before they deposited.

The loan is a participation in repayments. A unit is not a deed, not bushels, and not a share of land appreciation.

## The demo loan

| | |
| --- | --- |
| Farmer receives | $100,000 |
| Fees | $0 |
| Agreed repayment | $108,000, one payment, one year (8% simple) |
| Paid first (senior, LOAN-0001-SR) | 800 units. Cap $105. Paid before the other class. |
| Paid second (junior, LOAN-0001-JR) | 200 units. Cap $120. Losses hit this class first. |
| Pledge | None |

Waterfall, the rule this demo uses:

```
S(C) = min(C, 84,000)
J(C) = min(C − S(C), 24,000)
per unit = class pool / units in that class
```

Senior interest is paid before junior principal. At full collection the weighted yield is 8%. Tranching changes who bears a shortfall. It does not create extra money.

| Collected | Paid first, per $100 | Paid second, per $100 |
| --- | --- | --- |
| $108,000 | $105 (+5%) | $120 (+20%) |
| $104,000 | $105 (+5%) | $100 (0%) |
| $100,000 | $105 (+5%) | $80 (−20%) |
| $90,000 | $105 (+5%) | $30 (−70%) |
| $84,000 | $105 (+5%) | $0 (−100%) |
| $80,000 | $100 (0%) | $0 |
| $70,000 | $87.50 (−12.5%) | $0 |
| $0 | $0 | $0 |

If $90,000 is all that arrives, $18,000 is still outstanding. Nothing is seized to cover it. $60,000 and then $30,000 land in the same place as one $90,000 receipt. Cash above $108,000 goes back to the payer. The same payment id cannot be applied twice. A missed due date marks the loan past due. It is not resolved until someone closes it. Holders are paid once, at close.

The 80/20 split and the 5% senior cap are the placeholders in the research notes. They are not a claim that those are the right live terms.

## What the screens do

Every screen says the dollars are play money, and that units cannot be resold.

1. **Apply.** Use of funds, region, crop, sale date, other bills, expected receipts, cash left on the sale date, and an optional competing offer. Farm documents are not collected.
2. **Offer.** Net cash, $0 fees, $108,000 owed, nothing pledged, and a stress case (price, yield, both, or a late sale). Published bank and USDA rates sit in a separate box. They are not a quote for this farm. USDA direct operating was 6% in December 2026. A farmer who qualifies should be shown that cheaper path. Against a 7.5% bank operating loan, this 8% demo costs $500 more on $100,000 for one year.
3. **Loss slider.** Side-by-side classes, dragged from $0 to $108,000, before any deposit. Reference points include $90,000. The agreed $108,000 does not move.
4. **Fund.** 800 and 200 unit caps, all or nothing, refund if the deadline wins. A deposit can be marked as coming from another chain; it still joins this one pool. That control is a label, not a bridge.
5. **Harvest.** Received, allocated, and paid are three different numbers. Allocated updates as receipts arrive. Paid stays $0 until close.

Out of scope: live money, AI scoring, secondary trading, investor eligibility across countries, and a pool of many loans.

## Contract

`contracts/src/HarvestLoan.sol` is the one program. It stores the terms hash, a fingerprint of the signed loan agreement (`agreementHash`, a placeholder in the demo), who bought which class, and the receipts. Deposits sit in the contract until both classes fill, then the principal goes to the farmer. A passed deadline refunds depositors and creates no debt. `preview` is the same waterfall the slider uses.

Rounding: a holder is paid `units × pool left / units left` for their class, rounded down, in 6-decimal units. The last holder in a class to claim gets the exact remainder, so every unit of cash is paid and none is left in the contract. For this 800 / 200 loan every whole dollar divides evenly, so the order of claims does not change anyone's payout. A fuzz test checks this for any receipt amount and any split of units.

```bash
cd contracts
forge install foundry-rs/forge-std
forge test
```

## Run the demo

You need Node 18 or newer and Foundry. One Terminal window, from the project folder. This works the same on Windows, macOS and Linux.

```bash
cd contracts && forge install foundry-rs/forge-std && cd ..   # first time only
npm --prefix web install                                      # first time only
npm --prefix web run demo
```

Open http://localhost:3000 for the homepage and http://localhost:3000/demo for the walkthrough. Leave that window open. The top bar starts the practice chain if it is off, and **Start a fresh loan** opens a new $100,000 story after one has already finished. Each screen has one orange button for the next step, and that button says what it is doing.

Walk through: review the offer, move the slider to $90,000, confirm, continue, reserve units, fill both classes, record $60,000 and then $30,000, then close. Paid first should show $105 per unit, paid second $30, and $18,000 still outstanding.

The keys in the website are the public practice-chain keys. They are play money on this computer.

## Arc testnet

Arc is Circle's chain. USDC pays for gas, so there is no second token. The testnet loan is the same 800 and 200 unit loan at 1/10,000 scale: units of $0.01, $10 borrowed, $10.80 owed. The faucet cannot give $100,000.

| | |
|---|---|
| Chain id | 5042002 |
| RPC | https://rpc.testnet.arc.io |
| Explorer | https://explorer.testnet.arc.io |
| USDC (6 decimals) | 0x3600000000000000000000000000000000000000 |
| Faucet | https://faucet.circle.com (choose Arc Testnet) |

Run the whole loan on Arc testnet, from the project folder:

```bash
npm --prefix web run arc -- wallet   # makes a throwaway test key and prints its address
# Get test USDC for that address at the faucet, about $11 or more.
npm --prefix web run arc             # deploys, funds, repays, closes and claims, then checks the books
```

The script prints an explorer link for every step. It deploys a new contract on each run. The test key is saved in `~/.arc-testnet-key`, outside the project. It works on Arc testnet only. Never use a key that holds real money.

A full run on Arc testnet: https://explorer.testnet.arc.io/address/0x5f3d9c35512ab9b687b607f2d231e6589eb54ca5

Stock Foundry also works. `contracts/script/DeployArc.s.sol` deploys the same loan on its own. Arc's Foundry fork is not needed.

## The hosted demo

A Vercel build has no Anvil. It runs the same compiled contracts on a JavaScript EVM inside each visitor's browser (`web/lib/browser-chain.mjs`). A page reload starts a new loan.

`npm --prefix web run chain` writes the compiled contracts to `web/lib/contracts.json`. After you change a contract, run it and commit that file.

To try the hosted behavior locally, set `BROWSER_CHAIN=1` before you build or start the website.
