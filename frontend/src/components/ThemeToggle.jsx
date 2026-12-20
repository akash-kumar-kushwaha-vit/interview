import { Monitor, Moon, Sun } from "lucide-react";
import { useInterview } from "../store/interviewStore";

const OPTIONS = [
  { id: "light", label: "Light", Icon: Sun },
  { id: "dark", label: "Dark", Icon: Moon },
  { id: "system", label: "System", Icon: Monitor },
];

export default function ThemeToggle({ compact = false, className = "" }) {
  const { themePreference, theme, setTheme, toggleTheme } = useInterview();

  if (compact) {
    const ActiveIcon = themePreference === "system" ? Monitor : theme === "light" ? Sun : Moon;
    return (
      <button
        type="button"
        className={`btn-ghost btn-sm ${className}`.trim()}
        onClick={toggleTheme}
        aria-label={`Theme: ${themePreference} (${theme}). Click to switch.`}
        title={`Theme: ${themePreference}`}
      >
        <ActiveIcon size={15} aria-hidden="true" />
        <span className="capitalize">{themePreference}</span>
      </button>
    );
  }

  return (
    <div className={`theme-toggle-group ${className}`.trim()} role="group" aria-label="Theme preference">
      {OPTIONS.map((option) => {
        const active = themePreference === option.id;
        const OptionIcon = option.Icon;
        return (
          <button
            key={option.id}
            type="button"
            className={`theme-toggle-option ${active ? "active" : ""}`}
            onClick={() => setTheme(option.id)}
            aria-pressed={active}
            title={`${option.label} theme`}
          >
            <OptionIcon size={13.5} aria-hidden="true" />
            <span className="hidden sm:inline">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
