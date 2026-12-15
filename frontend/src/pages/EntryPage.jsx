import { Link } from "react-router-dom";
import ThemeToggle from "../components/ThemeToggle";
import "../styles/Workspace.css";

export default function EntryPage() {
  return (
    <main className="workspace-entry">
      <header className="workspace-brand">
        <Link to="/" className="brand-link">
          <span className="workspace-brand-mark" aria-hidden="true">IV</span>
          <span>IntelliView Pro</span>
        </Link>
        <ThemeToggle />
      </header>
      <section className="entry-content" aria-labelledby="entry-title">
        <p className="eyebrow">Interview workspace</p>
        <h1 id="entry-title">Where would you like to go?</h1>
        <p className="entry-intro">Sign in to continue to the workspace that fits your role.</p>
        <div className="entry-options">
          <Link className="entry-option" to="/candidate/login">
            <span className="entry-icon" aria-hidden="true">↗</span>
            <span className="entry-option-copy">
              <strong>I’m a candidate</strong>
              <span>Sign in to take your assigned test.</span>
            </span>
            <span className="entry-arrow" aria-hidden="true">→</span>
          </Link>
          <Link className="entry-option" to="/company/login">
            <span className="entry-icon company-icon" aria-hidden="true">▦</span>
            <span className="entry-option-copy">
              <strong>I’m hiring</strong>
              <span>Sign in to create and manage assessments.</span>
            </span>
            <span className="entry-arrow" aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
      <footer className="workspace-footer">IntelliView Pro · Interview assessments</footer>
    </main>
  );
}
