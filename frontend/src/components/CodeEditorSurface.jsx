import { useEffect, useState } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { oneDark } from "@codemirror/theme-one-dark";
import "../styles/CodeEditorSurface.css";

const languageLoaders = {
  cpp: () => import("@codemirror/lang-cpp").then(({ cpp }) => cpp()),
  go: () => import("@codemirror/lang-go").then(({ go }) => go()),
  java: () => import("@codemirror/lang-java").then(({ java }) => java()),
  javascript: () => import("@codemirror/lang-javascript").then(({ javascript }) => javascript()),
  python: () => import("@codemirror/lang-python").then(({ python }) => python()),
  rust: () => import("@codemirror/lang-rust").then(({ rust }) => rust()),
};

export default function CodeEditorSurface({
  value,
  onChange,
  language = "python",
  theme = "dark",
  fontSize = 13.5,
  ariaLabel,
  readOnly = false,
  className = "",
}) {
  const [languageResult, setLanguageResult] = useState(null);

  useEffect(() => {
    let active = true;
    const loadLanguage = languageLoaders[language] || languageLoaders.python;
    loadLanguage()
      .then((extension) => {
        if (active) setLanguageResult({ language, extension });
      })
      .catch(() => {
        if (active) setLanguageResult({ language, failed: true });
      });

    return () => { active = false; };
  }, [language]);

  const languageExtension = languageResult?.language === language
    ? languageResult.extension
    : null;
  const languageLoadFailed = languageResult?.language === language && languageResult.failed;

  if (languageLoadFailed) {
    return (
      <p className="rounded-lg border border-[rgba(220,38,38,0.3)] bg-[var(--red-soft)] p-3 text-xs text-[var(--red-text)]" role="alert">
        Couldn’t load syntax support for this language. Reload the page to retry.
      </p>
    );
  }
  if (!languageExtension) {
    return (
      <div className={`grid place-items-center min-h-[240px] text-xs text-[var(--text-muted)] ${className}`.trim()} role="status">
        Loading {language} editor…
      </div>
    );
  }

  return (
    <div style={{ fontSize: `${fontSize}px` }} className={`h-full w-full ${className}`.trim()}>
      <CodeMirror
        className="code-editor-surface h-full"
        value={value}
        onChange={onChange}
        extensions={[languageExtension]}
        theme={theme === "light" ? "light" : oneDark}
        aria-label={ariaLabel}
        readOnly={readOnly}
        indentWithTab
        basicSetup={{
          lineNumbers: true,
          highlightActiveLine: true,
          foldGutter: true,
          bracketMatching: true,
          closeBrackets: true,
          indentOnInput: true,
          autocompletion: false,
        }}
      />
    </div>
  );
}
