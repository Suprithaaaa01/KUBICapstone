import Link from "next/link";

const REPO = "https://github.com/Suprithaaaa01/KUBICapstone";

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="wrap">
        <Link href="/" className="wordmark">
          Community farm loans
        </Link>
        <nav className="site-nav" aria-label="Site">
          <Link href="/#how">How it works</Link>
          <Link href="/#compare">Compare</Link>
          <Link href="/#built">What is built</Link>
          <a href={REPO}>GitHub</a>
        </nav>
        <span className="pill">Play money</span>
        <Link href="/demo" className="cta">
          Try the demo
        </Link>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="wrap">
        <p>
          Play money only. This is not a loan offer, a security, or a guarantee. Units cannot be resold. Published
          rates are context, not a quote for any farm.
        </p>
        <p>
          KUBI capstone. <a href={REPO}>Source on GitHub</a>
        </p>
      </div>
    </footer>
  );
}
