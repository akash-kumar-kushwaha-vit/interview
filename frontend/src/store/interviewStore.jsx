import { createContext, useCallback, useContext, useEffect, useState } from "react";
import axios from "axios";

const InterviewContext = createContext(null);
const AUTH_CHANNEL_NAME = "intelliview_auth";

export const InterviewProvider = ({ children }) => {
  const [themePreference, setThemePreference] = useState("system");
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
  }, [theme]);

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
  const [backendUrl, setBackendUrl] = useState(() => {
    const raw = import.meta.env.VITE_BACKEND_URL !== undefined
      ? String(import.meta.env.VITE_BACKEND_URL).trim()
      : "http://localhost:8000";
    return raw.replace(/\/+$/, "");
  });
  const [lmStudioUrl, setLmStudioUrl] = useState("http://localhost:1234");
  const [history, setHistory] = useState([]);
  const [technicalCritiques, setTechnicalCritiques] = useState([]);

  const [jobRole, setJobRole] = useState("");
  const [questions, setQuestions] = useState([]);
  const [currentQuestionIdx, setCurrentQuestionIdx] = useState(0);
  const [questionResults, setQuestionResults] = useState([]);
  const [phase, setPhase] = useState("intro");

  // Authentication lives strictly in React memory backed by HttpOnly JWT cookies
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);

  const [technicalPhase, setTechnicalPhase] = useState("coding");
  const [submittedCode, setSubmittedCode] = useState("");
  const [followUps, setFollowUps] = useState([]);
  const [currentScore, setCurrentScore] = useState(0);
  const [technicalIntroStage, setTechnicalIntroStage] = useState(0);
  const [isClosedBook, setIsClosedBook] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState(null);

  const clearVolatileSessionState = useCallback(() => {
    setHistory([]);
    setTechnicalCritiques([]);
    setJobRole("");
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

  const broadcastAuthEvent = useCallback((type, nextUser = null) => {
    try {
      if (typeof BroadcastChannel !== "undefined") {
        const ch = new BroadcastChannel(AUTH_CHANNEL_NAME);
        ch.postMessage({ type, email: nextUser?.email || null, role: nextUser?.role || null });
        ch.close();
      }
    } catch {
      // Ignore BroadcastChannel errors
    }
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const response = await axios.get(`${backendUrl}/api/auth/me`, { withCredentials: true });
      const verified = response.data || null;
      setUser(verified);
      if (["light", "dark", "system"].includes(verified?.preferences?.theme)) {
        setThemePreference(verified.preferences.theme);
      }
      return verified;
    } catch {
      setUser(null);
      return null;
    } finally {
      setAuthReady(true);
    }
  }, [backendUrl]);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const setAuthenticatedUser = useCallback((nextUser) => {
    clearVolatileSessionState();
    setUser(nextUser);
    setAuthReady(true);
    if (["light", "dark", "system"].includes(nextUser?.preferences?.theme)) {
      setThemePreference(nextUser.preferences.theme);
    }
    broadcastAuthEvent(nextUser ? "login" : "logout", nextUser);
  }, [broadcastAuthEvent, clearVolatileSessionState]);

  const logout = useCallback(async ({ skipServer = false } = {}) => {
    clearVolatileSessionState();
    setUser(null);
    setAuthReady(true);
    broadcastAuthEvent("logout", null);
    if (!skipServer) {
      try {
        await axios.post(`${backendUrl}/api/auth/logout`, {}, { withCredentials: true });
      } catch {
        // Already cleared locally
      }
    }
  }, [backendUrl, broadcastAuthEvent, clearVolatileSessionState]);

  useEffect(() => {
    let channel = null;
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
      channel.onmessage = (msg) => {
        if (msg?.data?.type === "logout") {
          clearVolatileSessionState();
          setUser(null);
          setAuthReady(true);
        } else if (msg?.data?.type === "login") {
          clearVolatileSessionState();
          refreshSession();
        }
      };
    }
    return () => {
      channel?.close();
    };
  }, [clearVolatileSessionState, refreshSession]);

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

  const reset = () => {
    clearVolatileSessionState();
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
        authReady,
        setUser,
        setAuthenticatedUser,
        refreshSession,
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
