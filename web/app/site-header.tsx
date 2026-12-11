"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function SiteHeader() {
  const onDemo = usePathname() === "/demo";

  return (
    <header className="site-header">
      <div className="wrap">
        <div className="brand">
          <Link href="/" className="wordmark">
            <span className="mark" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
            Root Capital
          </Link>
          <span className="pill">Play money</span>
        </div>
        {!onDemo && (
          <Link href="/demo" className="cta">
            Try the demo
          </Link>
        )}
      </div>
    </header>
  );
}
