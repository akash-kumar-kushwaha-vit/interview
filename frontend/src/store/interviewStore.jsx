import { createContext, useCallback, useContext, useEffect, useState } from "react";

const InterviewContext = createContext(null);

export const InterviewProvider = ({ children }) => {
  const [themePreference, setThemePreference] = useState(() => {
    try {
      const saved = localStorage.getItem("intelliview_theme");
      return saved === "light" || saved === "dark" || saved === "system" ? saved : "system";
    } catch {
      return "system";
    }
  });

  const [systemTheme, setSystemTheme] = useState(() => (
    typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: light)").matches
      ? "light"
      : "dark"
  ));

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return undefined;
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const update = () => setSystemTheme(media.matches ? "light" : "dark");
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  const theme = themePreference === "system" ? systemTheme : themePreference;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "light" ? "#F8FAFC" : "#09090B");
    try {
      localStorage.setItem("intelliview_theme", themePreference);
    } catch {
      // Ignore storage quota errors
    }
  }, [theme, themePreference]);

  const toggleTheme = useCallback(() => {
    setThemePreference((prev) => {
      if (prev === "light") return "dark";
      if (prev === "dark") return "system";
      return "light";
    });
  }, []);

  const setTheme = useCallback((nextTheme) => {
    if (nextTheme === "light" || nextTheme === "dark" || nextTheme === "system") {
      setThemePreference(nextTheme);
    }
  }, []);
  const [interviewType, setInterviewType] = useState("hr");
  const [currentQuestionId, setCurrentQuestionId] = useState("hr_1");
  const [backendUrl, setBackendUrl] = useState(import.meta.env.VITE_BACKEND_URL || "http://localhost:8000");
  const [lmStudioUrl, setLmStudioUrl] = useState("http://localhost:1234");
  const [history, setHistory] = useState([]);
  const [technicalCritiques, setTechnicalCritiques] = useState([]);

  // Phase 2: Technical round state
  const [jobRole, setJobRole] = useState("");
  const [questions, setQuestions] = useState([]);
  const [currentQuestionIdx, setCurrentQuestionIdx] = useState(0);
  const [questionResults, setQuestionResults] = useState([]);
  const [phase, setPhase] = useState("intro"); // 'intro' | 'loading' | 'quiz' | 'done'

  // User auth state
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("openmock_user") || "null");
    } catch {
      return null;
    }
  });

  // Progressive Coding Round sub-phases: 'coding' | 'evaluating' | 'followup1' | 'followup2' | 'done'
  const [technicalPhase, setTechnicalPhase] = useState("coding");
  const [submittedCode, setSubmittedCode] = useState("");
  const [followUps, setFollowUps] = useState([]);
  const [currentScore, setCurrentScore] = useState(0);
  const [technicalIntroStage, setTechnicalIntroStage] = useState(0);
  const [isClosedBook, setIsClosedBook] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState(null);

  const addMessage = (role, content) => {
    setHistory((prev) => [...prev, { role, content }]);
  };

  const addCritique = (critique) => {
    setTechnicalCritiques((prev) => [...prev, critique]);
  };

  const addQuestionResult = (idx, result) => {
    setQuestionResults((prev) => {
      const updated = [...prev];
      updated[idx] = result;
      return updated;
    });
  };

  const logout = useCallback(() => {
    localStorage.removeItem("openmock_user");
    setUser(null);
    setHistory([]);
    setTechnicalCritiques([]);
    setQuestions([]);
    setCurrentQuestionIdx(0);
    setQuestionResults([]);
    setPhase("intro");
    setTechnicalPhase("coding");
    setSubmittedCode("");
    setFollowUps([]);
    setCurrentScore(0);
    setTechnicalIntroStage(0);
    setIsClosedBook(false);
    setActiveSessionId(null);
  }, []);

  const reset = () => {
    setHistory([]);
    setTechnicalCritiques([]);
    setQuestions([]);
    setCurrentQuestionIdx(0);
    setQuestionResults([]);
    setPhase("intro");
    setTechnicalPhase("coding");
    setSubmittedCode("");
    setFollowUps([]);
    setCurrentScore(0);
    setTechnicalIntroStage(0);
  };

  return (
    <InterviewContext.Provider
      value={{
        interviewType,
        setInterviewType,
        currentQuestionId,
        setCurrentQuestionId,
        backendUrl,
        setBackendUrl,
        lmStudioUrl,
        setLmStudioUrl,
        history,
        addMessage,
        setHistory,
        technicalCritiques,
        setTechnicalCritiques,
        addCritique,
        jobRole,
        setJobRole,
        questions,
        setQuestions,
        currentQuestionIdx,
        setCurrentQuestionIdx,
        questionResults,
        setQuestionResults,
        addQuestionResult,
        phase,
        setPhase,
        user,
        setUser,
        logout,
        technicalPhase,
        setTechnicalPhase,
        submittedCode,
        setSubmittedCode,
        followUps,
        setFollowUps,
        currentScore,
        setCurrentScore,
        technicalIntroStage,
        setTechnicalIntroStage,
        isClosedBook,
        setIsClosedBook,
        activeSessionId,
        setActiveSessionId,
        theme,
        themePreference,
        setTheme,
        toggleTheme,
        reset,
      }}
    >
      {children}
    </InterviewContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useInterview = () => useContext(InterviewContext);
