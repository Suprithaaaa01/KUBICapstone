"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { REPO } from "./site-chrome";

const SECTIONS = [
  ["/#how", "How it works"],
  ["/#compare", "Compare with banks"],
  ["/#built", "What is built"],
];

export function SiteHeader() {
  const onDemo = usePathname() === "/demo";
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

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
            Community farm loans
          </Link>
          <span className="pill">Play money</span>
        </div>
        <div
          className="menu"
          ref={menu}
          onBlur={(event) => {
            // Close when keyboard focus moves out of the menu.
            if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
          }}
        >
          <button
            ref={toggle}
            type="button"
            className="menu-button"
            aria-expanded={open}
            aria-controls="site-menu"
            onClick={() => setOpen(!open)}
          >
            About
          </button>
          <nav id="site-menu" className="menu-panel" aria-label="Site" hidden={!open}>
            {SECTIONS.map(([href, label]) => (
              <Link key={href} href={href} onClick={() => setOpen(false)}>
                {label}
              </Link>
            ))}
            <a href={REPO} onClick={() => setOpen(false)}>
              GitHub
            </a>
          </nav>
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
