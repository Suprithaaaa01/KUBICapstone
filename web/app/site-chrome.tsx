export const REPO = "https://github.com/Suprithaaaa01/KUBICapstone";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="wrap">
        <p>
          Play money only. This is not an investment offer, a security, or a guarantee. Units cannot be resold. Published
          rates are context, not a quote for any farm.
        </p>
        <p>
          KUBI capstone. <a href={REPO}>Source on GitHub</a>
        </p>
      </div>
    </footer>
  );
}
