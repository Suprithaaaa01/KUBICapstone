import Link from "next/link";
import { Field } from "./field";

const STEPS = [
  ["Apply", "The farmer states the use of funds, region, crop, sale date and other bills. No farm documents are collected."],
  ["Offer", "$100,000 in cash, $0 in fees, $108,000 owed, nothing pledged. A stress case shows what a bad year does."],
  ["Fund", "Lenders reserve $100 units. Both classes must fill, or every deposit is refunded."],
  ["Harvest", "Receipts arrive. Received, allocated and paid are three separate numbers."],
  ["Close", "Holders are paid once. Anything short stays owed, and nothing is seized."],
];

export default function Page() {
  return (
    <main>
      <section className="hero">
        <div className="wrap">
          <div>
            <h1>A grower needs $100,000 before planting.</h1>
            <p>
              A community funds one investment in $100 pieces. Each pixel here is one piece. Drag how much the farmer pays
              back and watch who gets paid first, and who takes the loss.
            </p>
            <div className="hero-actions">
              <Link href="/demo" className="cta">
                Try the demo
              </Link>
              <Link href="/#how" className="text-link">
                How it works
              </Link>
            </div>
          </div>
          <Field />
        </div>
      </section>

      <section className="section" id="places">
        <div className="wrap">
          <h2>Two places in line</h2>
          <p className="lead">
            Lenders choose where they stand. The rule is fixed before anyone deposits: paid first gets its interest before
            paid second gets its principal back.
          </p>
          <div className="places">
            <div className="place first">
              <h3>Paid first</h3>
              <p>
                Paid before anyone else, up to $105 per $100. Full return once $84,000 arrives. Gets its money back at
                $80,000 and loses principal below that.
              </p>
            </div>
            <div className="place second">
              <h3>Paid second</h3>
              <p>
                Paid after the first class, up to $120 per $100. Breaks even at $104,000 and gets $0 at $84,000 or less.
                If the farmer repays only the $100,000 borrowed, a unit returns $80.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="section" id="how">
        <div className="wrap">
          <h2>How it works</h2>
          <ol className="how">
            {STEPS.map(([title, body]) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </main>
  );
}
