import { createContext, useCallback, useContext, useEffect, useState } from "react";

const InterviewContext = createContext(null);

export const InterviewProvider = ({ children }) => {
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem("intelliview_theme");
      return saved === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    try {
      localStorage.setItem("intelliview_theme", theme);
    } catch {
      // Ignore storage quota errors
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === "light" ? "dark" : "light"));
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
