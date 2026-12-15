import { useInterview } from "../store/interviewStore";

export default function ThemeToggle({ className = "" }) {
  const { theme, toggleTheme } = useInterview();
  const isLight = theme === "light";

  return (
    <button
      type="button"
      className={`theme-toggle-btn ${className}`.trim()}
      onClick={toggleTheme}
      aria-label={`Switch to ${isLight ? "dark" : "light"} theme`}
      aria-pressed={isLight}
      title={`Switch to ${isLight ? "dark" : "light"} mode`}
    >
      <span aria-hidden="true">{isLight ? "🌙" : "☀️"}</span>
      <span>{isLight ? "Dark" : "Light"}</span>
    </button>
  );
}
