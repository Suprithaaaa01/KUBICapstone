"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  closeAndPay,
  explainChainError,
  fillRemaining,
  fundUnits,
  markDueDate,
  passFundingDeadline,
  readLoan,
  startFreshLoan,
  recordReceipt,
  type LoanView,
} from "../../lib/chain";
import { coverageLabel, postReceipt, reconcile, stressCase } from "../../lib/demo.mjs";
import {
  dollarsToBase,
  formatReturn,
  formatUsd,
  holderPayout,
  splitCollected,
  termsFromPrincipalDollars,
} from "../../lib/waterfall.mjs";

const TERMS = termsFromPrincipalDollars(100_000);
const DUE = 108_000;
const POINTS = [108_000, 104_000, 100_000, 90_000, 84_000, 80_000, 70_000, 0];
const STEPS = ["Apply", "Offer", "Loss slider", "Fund", "Harvest"];

type Receipt = { id: string; amount: number; accepted: number; returned: number };
type Tranche = "first" | "second";

const initialFarm = {
  purpose: "Rent land and buy seed",
  region: "Kansas",
  crop: "Corn",
  saleDate: "2027-12-05",
  obligations: "Fuel, labor, and the other bills already reflected in the cash figure below",
  comparable: "",
  cropReceipts: "200000",
  cashOnDate: "135000",
};

function money(dollars: number) {
  return dollars.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

function dateLabel(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function whole(value: string) {
  const parsed = Number(value.replace(/,/g, ""));
  return Number.isInteger(parsed) ? parsed : NaN;
}

export function Demo() {
  const [step, setStep] = useState(0);
  const [farm, setFarm] = useState(initialFarm);
  const [stress, setStress] = useState("base");
  const [preview, setPreview] = useState(DUE);
  const [tranche, setTranche] = useState<Tranche>("second");
  const [units, setUnits] = useState(5);
  const [source, setSource] = useState("local");
  const [confirmed, setConfirmed] = useState(false);
  const [yourFirst, setYourFirst] = useState(0);
  const [yourSecond, setYourSecond] = useState(0);
  const [filledFirst, setFilledFirst] = useState(0);
  const [filledSecond, setFilledSecond] = useState(0);
  const [released, setReleased] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [duePassed, setDuePassed] = useState(false);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [closed, setClosed] = useState(false);
  const [receiptAmount, setReceiptAmount] = useState("60000");
  const [receiptId, setReceiptId] = useState("harvest-1");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [link, setLink] = useState<"checking" | "on" | "off">("checking");
  const [pending, setPending] = useState("");
  const [loanAddress, setLoanAddress] = useState("");
  const [fundBy, setFundBy] = useState(0n);
  const [timestamp, setTimestamp] = useState(0n);
  const [farmerCash, setFarmerCash] = useState(0n);
  const [audit, setAudit] = useState<ReturnType<typeof reconcile> | null>(null);
  const refreshRef = useRef<() => Promise<LoanView | null>>(async () => null);

  const cropReceipts = whole(farm.cropReceipts);
  const cashOnDate = whole(farm.cashOnDate);
  const scenario = stressCase(
    Number.isInteger(cropReceipts) ? cropReceipts : 0,
    Number.isInteger(cashOnDate) ? cashOnDate : 0,
    stress,
  );
  const localBooks = reconcile({ filledFirst, filledSecond, released, cancelled, receipts, closed });
  const books = audit ?? localBooks;
  const accepted = books.accepted;
  const liveSplit = splitCollected(TERMS, dollarsToBase(accepted));
  const previewSplit = splitCollected(TERMS, dollarsToBase(preview));
  const daysLeft = fundBy > timestamp ? Math.max(0, Math.ceil(Number(fundBy - timestamp) / 86400)) : link === "on" ? 0 : 30;
  const yourUnits = tranche === "first" ? yourFirst : yourSecond;
  const typedUnits = Number.isInteger(units) && units > 0 ? units : 0;
  const previewUnits = yourUnits > 0 ? yourUnits : typedUnits;
  const status = cancelled
    ? "Refunded"
    : !released
      ? "Raising"
      : closed
        ? "Resolved"
        : duePassed && accepted < DUE
          ? "Past due"
          : "On track";

  const farmReady =
    farm.purpose.trim() &&
    farm.region.trim() &&
    farm.crop.trim() &&
    farm.saleDate &&
    Number.isInteger(cropReceipts) &&
    cropReceipts > 0 &&
    Number.isInteger(cashOnDate) &&
    cashOnDate >= 0;

  function applyView(view: LoanView | null) {
    if (!view) {
      setLink("off");
      setAudit(null);
      return null;
    }
    setLink("on");
    setLoanAddress(view.loan);
    setFilledFirst(view.firstFilled);
    setFilledSecond(view.secondFilled);
    setYourFirst(view.yourFirst);
    setYourSecond(view.yourSecond);
    setReleased(view.phase === 1 || view.phase === 3);
    setCancelled(view.phase === 2);
    setClosed(view.phase === 3);
    setDuePassed(view.status === 2);
    setReceipts(view.receipts);
    setFundBy(view.fundBy);
    setTimestamp(view.timestamp);
    setFarmerCash(view.farmerCash);
    const heldCollections = view.accepted - view.claimed;
    setAudit({
      deposits: view.deposits,
      disbursed: view.disbursed,
      refunded: view.refunded,
      heldDeposits: view.heldDeposits,
      gross: view.gross,
      returned: view.returned,
      accepted: view.accepted,
      distributed: view.claimed,
      heldCollections,
      depositsBalance: view.deposits === view.disbursed + view.refunded + view.heldDeposits,
      collectionsBalance: view.gross === view.claimed + view.returned + heldCollections,
    });
    return view;
  }

  refreshRef.current = async () => applyView(await readLoan());

  useEffect(() => {
    void refreshRef.current();
    const timer = setInterval(() => void refreshRef.current(), 4000);
    return () => clearInterval(timer);
  }, []);

  function updateFarm(key: keyof typeof farm, value: string) {
    setFarm((current) => ({ ...current, [key]: value }));
    setError("");
  }

  async function run(id: string, work: () => Promise<string>) {
    setPending(id);
    setError("");
    try {
      setNotice(await work());
    } catch (caught) {
      setError(explainChainError(caught));
    } finally {
      setPending("");
    }
  }

  async function startPractice() {
    await run(link === "on" ? "fresh" : "chain", async () => {
      await startFreshLoan();
      setStep(0);
      setConfirmed(false);
      setReceiptId("harvest-1");
      await refreshRef.current();
      return "A new $100,000 investment is open. Start with Review the offer.";
    });
  }

  async function reserve() {
    if (link !== "on") {
      setError("The practice chain is off. Use Start the practice chain at the top of the page.");
      return;
    }
    if (!confirmed) {
      setError("Go back to the loss slider and confirm the $90,000 case before depositing.");
      setStep(2);
      return;
    }
    const cap = tranche === "first" ? 800 : 200;
    const filled = tranche === "first" ? filledFirst : filledSecond;
    const open = cap - filled;
    const className = tranche === "first" ? "paid-first" : "paid-second";
    if (open < 1) {
      setError("That class is already full.");
      return;
    }
    if (!Number.isInteger(units) || units < 1 || units > open) {
      setError(`Choose between 1 and ${open} units still open in that class.`);
      return;
    }
    await run("reserve", async () => {
      await fundUnits(tranche === "first", units, source);
      await refreshRef.current();
      return `Reserved ${units} ${className} units. ${money(units * 100)} is held until both classes fill.`;
    });
  }

  async function fillRest() {
    if (yourFirst + yourSecond < 1) {
      setError("Reserve your own units before filling the rest of the investment.");
      return;
    }
    await run("fill", async () => {
      await fillRemaining();
      await refreshRef.current();
      return "Both classes are full. The contract released $100,000 to the farmer. Next, record the harvest.";
    });
  }

  async function missDeadline() {
    if (released) return;
    await run("deadline", async () => {
      await passFundingDeadline();
      await refreshRef.current();
      return "The deadline passed before the investment filled. Deposits were refunded and the farmer owes nothing.";
    });
  }

  async function addReceipt(amount: number, id: string, pendingId: string) {
    const posted = postReceipt({
      due: DUE,
      acceptedSoFar: accepted,
      amount,
      paymentId: id,
      usedIds: receipts.map((receipt) => receipt.id),
    });
    if ("error" in posted && posted.error) {
      setError(posted.error);
      return;
    }
    await run(pendingId, async () => {
      await recordReceipt(amount, id);
      const view = await refreshRef.current();
      setReceiptId(`harvest-${(view?.receipts.length ?? receipts.length) + 1}`);
      const got = view ? Number(view.repaid / 1_000_000n) : accepted + amount;
      return `Recorded ${money(amount)}. The contract has accepted ${money(got)} so far.`;
    });
  }

  async function passDueDate() {
    await run("due", async () => {
      await markDueDate();
      await refreshRef.current();
      return "The due date has passed. The investment stays open until someone closes it and pays holders.";
    });
  }

  async function closeLoan() {
    await run("close", async () => {
      await closeAndPay();
      const view = await refreshRef.current();
      const paid = view
        ? formatUsd(yourAllocation(view.yourFirst, view.yourSecond, splitCollected(TERMS, view.repaid)))
        : "";
      return `The investment is closed. Holders were paid once. Your units received ${paid}. Anything still short of $108,000 remains owed.`;
    });
  }

  const sliderNote = useMemo(() => {
    const senior = formatUsd(previewSplit.firstPerUnit);
    const junior = formatUsd(previewSplit.secondPerUnit);
    return `At ${money(preview)}, paid first receives ${senior} per unit (${formatReturn(previewSplit.firstPerUnit)}) and paid second receives ${junior} per unit (${formatReturn(previewSplit.secondPerUnit)}). The amount agreed stays ${money(DUE)}.`;
  }, [preview, previewSplit]);

  const className = tranche === "first" ? "paid-first" : "paid-second";
  const heldUnits = yourFirst + yourSecond;
  let fundingHint = `Next, reserve ${typedUnits} ${className} units. That deposits ${money(typedUnits * 100)} and holds it until both classes fill.`;
  let fundingLabel = pending === "reserve" ? `Reserving ${typedUnits} ${className} units…` : `Reserve ${typedUnits} ${className} units`;
  let fundingNext: () => void = () => {
    void reserve();
  };
  if (cancelled) {
    fundingHint = "This raise was refunded. Open a fresh investment to walk through the story again.";
    fundingLabel = pending === "fresh" ? "Opening a fresh investment…" : "Start a fresh investment";
    fundingNext = () => void startPractice();
  } else if (released) {
    fundingHint = "Both classes are full and the farmer has the $100,000. Harvest receipts are the next step.";
    fundingLabel = "Enter harvest receipts";
    fundingNext = () => {
      setError("");
      setStep(4);
    };
  } else if (heldUnits > 0) {
    fundingHint = "Your units are reserved. Filling the rest sends $100,000 to the farmer. If the deadline wins first, everyone is refunded.";
    fundingLabel = pending === "fill" ? "Filling the rest of the investment…" : "Fill the remaining units";
    fundingNext = () => void fillRest();
  } else if (!confirmed) {
    fundingHint = "Confirm the $90,000 case on the loss slider before any deposit.";
    fundingLabel = "Back to the loss slider";
    fundingNext = () => setStep(2);
  }

  let harvestHint = "Next, record a $60,000 receipt. Paid first takes all of it, because that class is paid before anyone else.";
  let harvestLabel = pending === "r60" ? "Recording the $60,000 receipt…" : "Record the $60,000 receipt";
  let harvestNext: () => void = () => {
    void addReceipt(60_000, receiptId, "r60");
  };
  if (accepted >= 90_000) {
    harvestHint = `The contract has accepted ${money(accepted)}: paid first ${formatUsd(liveSplit.firstPool)}, paid second ${formatUsd(liveSplit.secondPool)}, and ${formatUsd(liveSplit.stillOwed)} still owed. Close the investment to pay holders.`;
    harvestLabel = pending === "close" ? "Closing the investment and paying your units…" : "Close and pay holders";
    harvestNext = () => void closeLoan();
  } else if (accepted > 0) {
    harvestHint =
      accepted === 60_000
        ? "Record $30,000 next. Together with the first receipt, that is the $90,000 harvest."
        : `The contract has accepted ${money(accepted)} so far: paid first ${formatUsd(liveSplit.firstPool)}, paid second ${formatUsd(liveSplit.secondPool)}, and ${formatUsd(liveSplit.stillOwed)} still owed. Record $30,000 more, or close now with what has arrived.`;
    harvestLabel = pending === "r30" ? "Recording the $30,000 receipt…" : "Record the $30,000 receipt";
    harvestNext = () => void addReceipt(30_000, receiptId, "r30");
  }

  return (
    <>
      <div className="banner" role="note">
        <div className="wrap">
          <span>
            {link === "on"
              ? `Practice chain connected · ${loanAddress.slice(0, 6)}…${loanAddress.slice(-4)}`
              : link === "off"
                ? "Practice chain is offline"
                : "Checking the practice chain"}
            {link !== "checking" && (
              <button type="button" disabled={pending !== ""} onClick={() => void startPractice()}>
                {pending === "chain" || pending === "fresh"
                  ? "Opening a fresh investment…"
                  : link === "on"
                    ? "Start a fresh investment"
                    : "Start the practice chain"}
              </button>
            )}
          </span>
        </div>
      </div>
      <header className="top">
        <div className="wrap">
          <h1>Walk through one investment</h1>
          <p className="muted">Five steps, from application to payout. Each screen has one button for the next step.</p>
        </div>
      </header>
      <nav className="wrap steps" aria-label="Demo steps">
        {STEPS.map((label, index) => (
          <button
            key={label}
            className={step === index ? "on" : ""}
            disabled={index > 0 && !farmReady}
            onClick={() => {
              setError("");
              setStep(index);
            }}
          >
            {index + 1}. {label}
          </button>
        ))}
      </nav>
      <main className="wrap" style={{ paddingBottom: 48 }}>
        {notice && <p className="ok">{notice}</p>}
        {link === "off" && (
          <p className="warn">
            The practice chain is not running, so the buttons cannot move money yet. Start it from the bar at the top. The
            dollars stay on this computer.
          </p>
        )}
        {link === "on" && (closed || cancelled) && step < 4 && (
          <p className="warn">
            This investment is already finished. Use <strong>Start a fresh investment</strong> in the top bar before you demo it again.
          </p>
        )}
        {step === 0 && (
          <section className="card">
            <h2>Farmer application</h2>
            <p className="muted">
              Identity papers and farm documents stay off this screen. The demo investment is the $100,000 case: one year,
              one payment, 8% simple, no fees.
            </p>
            <div className="fields">
              <label>
                Use of funds
                <input value={farm.purpose} onChange={(event) => updateFarm("purpose", event.target.value)} />
              </label>
              <div className="two">
                <label>
                  Region
                  <input value={farm.region} onChange={(event) => updateFarm("region", event.target.value)} />
                </label>
                <label>
                  Crop
                  <input value={farm.crop} onChange={(event) => updateFarm("crop", event.target.value)} />
                </label>
              </div>
              <div className="two">
                <label>
                  Net cash needed
                  <input value="$100,000" readOnly />
                </label>
                <label>
                  Expected sale date
                  <input type="date" value={farm.saleDate} onChange={(event) => updateFarm("saleDate", event.target.value)} />
                </label>
              </div>
              <label>
                Other debt and expenses
                <textarea value={farm.obligations} onChange={(event) => updateFarm("obligations", event.target.value)} />
              </label>
              <div className="two">
                <label>
                  Expected crop receipts
                  <input value={farm.cropReceipts} onChange={(event) => updateFarm("cropReceipts", event.target.value)} />
                </label>
                <label>
                  Cash left on the sale date, after those bills
                  <input value={farm.cashOnDate} onChange={(event) => updateFarm("cashOnDate", event.target.value)} />
                </label>
              </div>
              <label>
                A comparable offer, if the farmer has one
                <textarea
                  placeholder="Optional. For example: bank operating loan near 7.5%, with land pledged."
                  value={farm.comparable}
                  onChange={(event) => updateFarm("comparable", event.target.value)}
                />
              </label>
            </div>
            {error && <p className="error">{error}</p>}
            <div className="actions">
              <button
                className="primary"
                onClick={() => {
                  if (!farmReady) {
                    setError("Add the use of funds, region, crop, sale date, and the two cash figures.");
                    return;
                  }
                  setError("");
                  setStep(1);
                }}
              >
                Review the offer
              </button>
            </div>
          </section>
        )}

        {step === 1 && (
          <div className="grid">
            <section className="card stack">
              <div>
                <h2>The offer</h2>
                <p className="muted">
                  {farm.region} · {farm.crop} · {farm.purpose}. Sale date {dateLabel(farm.saleDate)}.
                </p>
              </div>
              <div className="figures">
                <div className="figure">
                  <span>Net cash received</span>
                  <strong className="num">$100,000</strong>
                </div>
                <div className="figure">
                  <span>Fees</span>
                  <strong className="num">$0</strong>
                </div>
                <div className="figure fixed">
                  <span>Agreed repayment, due {dateLabel(farm.saleDate)}</span>
                  <strong className="num">$108,000</strong>
                </div>
              </div>
              <p>You keep the land and the equipment. Nothing is pledged. 8% simple interest, one payment after harvest.</p>
              <p className="tiny">Other obligations the farmer listed: {farm.obligations}</p>
              {farm.comparable.trim() && <p className="tiny">Comparable offer the farmer entered: {farm.comparable}</p>}
              <div>
                <h3>Cash on the due date</h3>
                <p className="tiny">
                  Illustrative starting point from the research notes, not a credit score. Coverage is cash on the due
                  date divided by $108,000.
                </p>
                <div className="chips" role="group" aria-label="Stress cases">
                  {[
                    ["base", "Base"],
                    ["price", "Price −15%"],
                    ["yield", "Yield −15%"],
                    ["both", "Both −15%"],
                    ["late", "Sale is late"],
                  ].map(([id, label]) => (
                    <button key={id} className={stress === id ? "on" : ""} onClick={() => setStress(id)}>
                      {label}
                    </button>
                  ))}
                </div>
                <p>
                  {scenario.label}: crop receipts {money(scenario.receipts)}, cash available {money(scenario.cash)}, coverage{" "}
                  <strong>{coverageLabel(scenario.cash, DUE)}</strong>.
                </p>
                {stress === "both" && (
                  <p>
                    If the farm sends all {money(scenario.cash)}, a paid-first unit receives $99.375 and a paid-second unit
                    receives $0.
                  </p>
                )}
                {stress === "late" && <p>A late sale can leave almost no cash on the due date, even in a profitable year.</p>}
              </div>
              <div className="actions">
                <button className="ghost" onClick={() => setStep(0)}>
                  Back
                </button>
                <button
                  className="primary"
                  onClick={() => {
                    if (stress === "both") setPreview(79_500);
                    setStep(2);
                  }}
                >
                  Continue to the lender preview
                </button>
              </div>
            </section>
            <aside className="cite">
              <h3>Published rates, not this farm&apos;s quote</h3>
              <p>Tenth District bank operating loans averaged about 7.5%, and farm real estate about 7%, in the Kansas City Fed Q3 2026 survey.</p>
              <p>USDA direct operating loans were 6% in December 2026. A farmer who qualifies should be shown that path.</p>
              <p>
                This demo is 8% and $0 in fees. Against a 7.5% loan, the extra cost on $100,000 for one year is $500. The
                reason to consider it is the missing pledge, not a lower rate.
              </p>
            </aside>
          </div>
        )}

        {step === 2 && (
          <section className="card stack">
            <div>
              <h2>Pick a place in line, then move the harvest slider</h2>
              <p className="muted">
                {farm.region} {farm.crop.toLowerCase()}. Coverage in the selected stress case is {coverageLabel(scenario.cash, DUE)}.{" "}
                {scenario.label}. This slider is a preview. It does not change the {money(DUE)} the farmer agreed to repay.
              </p>
            </div>
            <ClassCards
              picked={tranche}
              onPick={(next) => {
                setTranche(next);
                setUnits(next === "first" ? 10 : 5);
              }}
              split={previewSplit}
            />
            <LossSlider
              value={preview}
              split={previewSplit}
              note={sliderNote}
              onChange={setPreview}
            />
            <div className="two">
              <label>
                Units you would reserve at $100
                <input
                  type="number"
                  min={1}
                  max={tranche === "first" ? 800 : 200}
                  value={units}
                  onChange={(event) => setUnits(Number(event.target.value))}
                />
              </label>
              <label>
                Where the simulated dollars come from
                <select value={source} onChange={(event) => setSource(event.target.value)}>
                  <option value="local">This pool</option>
                  <option value="other-chain">Another chain, into this same pool</option>
                </select>
              </label>
            </div>
            <p>
              If you reserve {previewUnits} {tranche === "first" ? "paid-first" : "paid-second"} units and the farm pays{" "}
              {money(preview)}, your preview is{" "}
              <strong className="num">
                {formatUsd(holderPayout(BigInt(Math.max(previewUnits, 0)), tranche === "first" ? previewSplit.firstPerUnit : previewSplit.secondPerUnit))}
              </strong>
              . At the $90,000 case that is{" "}
              {formatUsd(holderPayout(BigInt(Math.max(previewUnits, 0)), tranche === "first" ? dollarsToBase(105) : dollarsToBase(30)))}.
            </p>
            <p className="tiny">
              Worked example from the notes: 10 paid-first units at $90,000 receive $1,050. Five paid-second units receive $150, a 70% loss.
              Series LOAN-0001-SR and LOAN-0001-JR. No resale. Published averages (about 7.5% bank operating, 6% USDA direct operating) are context, not a quote for this farm.
            </p>
            <label className="check">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => {
                  setConfirmed(event.target.checked);
                  if (event.target.checked) setError("");
                }}
              />
              <span>
                I looked at the $90,000 case. Paid first still receives $105 per unit. Paid second receives $30 per unit and
                loses 70%. These are play-money units, they cannot be resold, and nobody has guaranteed them.
              </span>
            </label>
            <p className="next-hint">This page only previews the split. The deposit happens on the next page, after you confirm the $90,000 case.</p>
            {error && <p className="error">{error}</p>}
            <div className="actions">
              <button className="ghost" onClick={() => setStep(1)}>
                Back to the offer
              </button>
              <button
                className="primary"
                onClick={() => {
                  if (!confirmed) {
                    setError("Check the box after you look at the $90,000 case. Then you can continue.");
                    return;
                  }
                  setError("");
                  setStep(3);
                }}
              >
                Continue to funding
              </button>
            </div>
          </section>
        )}

        {step === 3 && (
          <section className="card stack">
            <div>
              <h2>Funding</h2>
              <p className="muted">
                Both classes have to fill. If the deadline arrives first, every deposit is refunded and the farmer owes nothing.{" "}
                {daysLeft === 0 ? "The funding deadline has passed" : `${daysLeft} days remain`} on the practice chain{cancelled ? ", and this raise was cancelled" : ""}.
              </p>
            </div>
            <Progress label="Paid first · LOAN-0001-SR" filled={filledFirst} cap={800} tone="first" />
            <Progress label="Paid second · LOAN-0001-JR" filled={filledSecond} cap={200} tone="second" />
            <p>
              You hold {yourFirst} paid-first and {yourSecond} paid-second units
              {yourFirst + yourSecond > 0 ? `, deposited from ${source === "local" ? "this pool" : "another chain into this pool"}` : ""}.
            </p>
            {released && (
              <p className="ok">
                Both classes filled. The contract released {formatUsd(farmerCash)} to the farmer. The debt is $108,000.
              </p>
            )}
            {cancelled && <p className="bad">The raise did not fill. Deposits are refunded. The farmer has no debt on this investment.</p>}
            <p className="next-hint">{fundingHint}</p>
            {error && <p className="error">{error}</p>}
            <div className="actions">
              <button className="ghost" onClick={() => setStep(2)}>
                Back to the slider
              </button>
              <button className="primary" disabled={pending !== ""} onClick={fundingNext}>
                {fundingLabel}
              </button>
            </div>
            {!released && !cancelled && filledFirst + filledSecond > 0 && (
              <div className="actions">
                <button className="ghost" disabled={pending !== ""} onClick={() => void missDeadline()}>
                  {pending === "deadline" ? "Passing the deadline and refunding deposits…" : "Let the deadline pass instead"}
                </button>
              </div>
            )}
            <Books books={books} />
          </section>
        )}

        {step === 4 && (
          <section className="card stack">
            <div>
              <h2>Harvest receipts</h2>
              <p>
                Status: <strong>{status}</strong>. Agreed repayment stays <strong className="num">{money(DUE)}</strong>.
              </p>
            </div>
            {!released && !cancelled && <p>The investment has not funded, so there is nothing to collect and nothing is owed.</p>}
            {cancelled && <p className="bad">Investors were refunded. Outstanding debt on this investment is $0.</p>}
            {released && (
              <>
                <div className="figures">
                  <div className="figure">
                    <span>Received from the farmer</span>
                    <strong className="num">{money(accepted)}</strong>
                  </div>
                  <div className="figure">
                    <span>Allocated to your units</span>
                    <strong className="num">{formatUsd(yourAllocation(yourFirst, yourSecond, liveSplit))}</strong>
                  </div>
                  <div className="figure fixed">
                    <span>Paid to you</span>
                    <strong className="num">{closed ? formatUsd(yourAllocation(yourFirst, yourSecond, liveSplit)) : "$0"}</strong>
                  </div>
                </div>
                <p className="tiny">
                  Paid first as a class: {formatUsd(liveSplit.firstPool)}. Paid second as a class: {formatUsd(liveSplit.secondPool)}.
                  Still outstanding: {formatUsd(liveSplit.stillOwed)}. Holders are paid once, at close. Until then the middle number is only a projection.
                </p>
                {!closed && (
                  <div className="fields">
                    <p className="next-hint">{harvestHint}</p>
                    <div className="actions">
                      <button className="primary" disabled={pending !== ""} onClick={harvestNext}>
                        {harvestLabel}
                      </button>
                    </div>
                    <div className="two">
                      <label>
                        Receipt amount
                        <input value={receiptAmount} onChange={(event) => setReceiptAmount(event.target.value)} />
                      </label>
                      <label>
                        Payment id
                        <input value={receiptId} onChange={(event) => setReceiptId(event.target.value)} />
                      </label>
                    </div>
                    <div className="actions">
                      <button className="ghost" disabled={pending !== ""} onClick={() => void addReceipt(whole(receiptAmount), receiptId, "custom")}>
                        {pending === "custom" ? `Recording the ${money(whole(receiptAmount) || 0)} receipt…` : "Record a different receipt"}
                      </button>
                      {accepted > 0 && accepted < 90_000 && (
                        <button className="ghost" disabled={pending !== ""} onClick={() => void closeLoan()}>
                          {pending === "close" ? "Closing the investment and paying your units…" : "Close now with what has arrived"}
                        </button>
                      )}
                      <button className="ghost" disabled={pending !== "" || duePassed} onClick={() => void passDueDate()}>
                        {pending === "due" ? "Marking the due date as passed…" : duePassed ? "Due date has passed" : "Mark the due date as passed"}
                      </button>
                    </div>
                    <p className="tiny">
                      $60,000 followed by $30,000 settles to the same place as one $90,000 receipt: paid first $84,000, paid second $6,000, and $18,000 still outstanding.
                    </p>
                  </div>
                )}
                {closed && (
                  <>
                    <p className="ok">
                      Closed. Your units were paid {formatUsd(yourAllocation(yourFirst, yourSecond, liveSplit))}.{" "}
                      {liveSplit.stillOwed > 0n
                        ? `The unpaid part of ${money(DUE)} is still owed, and nothing was seized to cover it.`
                        : `The farmer repaid the full ${money(DUE)}.`}
                    </p>
                    <div className="actions">
                      <button className="primary" disabled={pending !== ""} onClick={() => void startPractice()}>
                        {pending === "fresh" ? "Opening a fresh investment…" : "Start a fresh investment"}
                      </button>
                    </div>
                  </>
                )}
                <ReceiptTable receipts={receipts} />
              </>
            )}
            {error && <p className="error">{error}</p>}
            <Books books={books} />
            <div className="actions">
              <button className="ghost" onClick={() => setStep(0)}>
                Back to the application
              </button>
            </div>
          </section>
        )}
      </main>
    </>
  );
}

function yourAllocation(
  firstUnits: number,
  secondUnits: number,
  split: ReturnType<typeof splitCollected>,
) {
  return holderPayout(BigInt(firstUnits), split.firstPerUnit) + holderPayout(BigInt(secondUnits), split.secondPerUnit);
}

function ClassCards({
  picked,
  onPick,
  split,
}: {
  picked: Tranche;
  onPick: (next: Tranche) => void;
  split: ReturnType<typeof splitCollected>;
}) {
  return (
    <div className="classes">
      <button className={`class-card first ${picked === "first" ? "picked" : ""}`} onClick={() => onPick("first")}>
        <h3>Paid first</h3>
        <p className="tiny">Senior · LOAN-0001-SR</p>
        <p>Funds $80,000. Paid before the other class, up to $105 per $100 unit. At this slider: {formatUsd(split.firstPerUnit)} ({formatReturn(split.firstPerUnit)}).</p>
        <p className="tiny">Full payback from $84,000 up. Principal is back at $80,000. Below that, this class loses money too. Worst shown case: $0.</p>
      </button>
      <button className={`class-card second ${picked === "second" ? "picked" : ""}`} onClick={() => onPick("second")}>
        <h3>Paid second</h3>
        <p className="tiny">Junior · LOAN-0001-JR</p>
        <p>Funds the other $20,000. Takes losses first. Cap is $120 per $100 unit. At this slider: {formatUsd(split.secondPerUnit)} ({formatReturn(split.secondPerUnit)}).</p>
        <p className="tiny">Breaks even at $104,000. If the farm repays only the $100,000 borrowed, this unit receives $80. At $84,000 or less, it receives $0.</p>
      </button>
    </div>
  );
}

function LossSlider({
  value,
  split,
  note,
  onChange,
}: {
  value: number;
  split: ReturnType<typeof splitCollected>;
  note: string;
  onChange: (value: number) => void;
}) {
  const dollarsOf = (value: bigint | number) => Number((typeof value === "bigint" ? value : BigInt(value)) / 1_000_000n);
  const senior = dollarsOf(split.firstPool);
  const junior = dollarsOf(split.secondPool);
  const owed = dollarsOf(split.stillOwed);
  return (
    <div>
      <label>
        How much the farmer pays back: <strong className="num">{money(value)}</strong>
        <input
          type="range"
          min={0}
          max={DUE}
          step={100}
          value={value}
          aria-label="How much the farmer pays back"
          onChange={(event) => onChange(Number(event.target.value))}
        />
      </label>
      <div className="chips">
        {POINTS.map((point) => (
          <button key={point} className={value === point ? "on" : ""} onClick={() => onChange(point)}>
            {money(point)}
          </button>
        ))}
      </div>
      <div className="bar" aria-hidden="true">
        <i className="s" style={{ width: `${(senior / DUE) * 100}%` }} />
        <i className="j" style={{ width: `${(junior / DUE) * 100}%` }} />
        <i className="o" style={{ width: `${(owed / DUE) * 100}%` }} />
      </div>
      <div className="legend">
        <span><i className="swatch" style={{ background: "var(--green)" }} /> Paid first {money(senior)}</span>
        <span><i className="swatch" style={{ background: "var(--gold)" }} /> Paid second {money(junior)}</span>
        <span><i className="swatch" style={{ background: "#d9cfc0" }} /> Still owed {money(owed)}</span>
      </div>
      <p>{note}</p>
    </div>
  );
}

function Progress({ label, filled, cap, tone }: { label: string; filled: number; cap: number; tone: string }) {
  return (
    <div>
      <strong>{label}</strong>
      <p className="tiny num">{filled} of {cap} units · {money(filled * 100)} of {money(cap * 100)}</p>
      <div className={`progress ${tone === "second" ? "second-bar" : ""}`}>
        <span style={{ width: `${(filled / cap) * 100}%` }} />
      </div>
    </div>
  );
}

function ReceiptTable({ receipts }: { receipts: Receipt[] }) {
  if (receipts.length === 0) return <p className="tiny">No receipts yet.</p>;
  return (
    <table>
      <thead>
        <tr>
          <th>Payment id</th>
          <th>Sent</th>
          <th>Accepted</th>
          <th>Returned to payer</th>
        </tr>
      </thead>
      <tbody>
        {receipts.map((receipt) => (
          <tr key={receipt.id}>
            <td>{receipt.id}</td>
            <td className="num">{money(receipt.amount)}</td>
            <td className="num">{money(receipt.accepted)}</td>
            <td className="num">{money(receipt.returned)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Books({
  books,
}: {
  books: ReturnType<typeof reconcile>;
}) {
  return (
    <div className="audit">
      <h3>Audit</h3>
      <p className={books.depositsBalance ? "ok" : "bad"}>
        Deposits {money(books.deposits)} = disbursed {money(books.disbursed)} + refunded {money(books.refunded)} + still held {money(books.heldDeposits)}.
      </p>
      <p className={books.collectionsBalance ? "ok" : "bad"}>
        Collections {money(books.gross)} = distributed {money(books.distributed)} + returned {money(books.returned)} + still held {money(books.heldCollections)}.
      </p>
    </div>
  );
}
