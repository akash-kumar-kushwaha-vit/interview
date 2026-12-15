import { useState, useEffect, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { useInterview } from "../store/interviewStore";
import ResumePreview from "../components/ResumePreview";
import ThemeToggle from "../components/ThemeToggle";
import "../styles/LandingPage.css";

const PRESET_ROLES = [
  "Frontend Developer",
  "Backend Engineer",
  "Full Stack Developer",
  "DevOps Engineer",
  "Data Scientist",
  "HR Manager",
];

export default function LandingPage() {
  const navigate = useNavigate();
  const {
    interviewType,
    setInterviewType,
    jobRole,
    setJobRole,
    backendUrl,
    lmStudioUrl,
    setLmStudioUrl,
    reset,
    user,
    logout,
    isClosedBook,
    setIsClosedBook,
    setActiveSessionId,
  } = useInterview();

  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");
  const [resumeError, setResumeError] = useState("");
  const [file, setFile] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const [extractedText, setExtractedText] = useState("");
  const [showPreview, setShowPreview] = useState(false);
  const [historyList, setHistoryList] = useState([]);
  const [activeSessions, setActiveSessions] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState("");

  const handleTypeChange = (type) => {
    setInterviewType(type);
  };

  const loadHistory = useCallback(async () => {
    if (!user?.access_token) return;
    setLoadingHistory(true);
    setHistoryError("");
    try {
      const headers = { Authorization: `Bearer ${user.access_token}` };
      const [reportsRes, sessionsRes] = await Promise.all([
        axios.get(`${backendUrl}/api/interview/reports`, { headers }),
        axios.get(`${backendUrl}/api/interview/sessions`, { headers }),
      ]);
      setHistoryList(Array.isArray(reportsRes.data) ? reportsRes.data : []);
      setActiveSessions(Array.isArray(sessionsRes.data) ? sessionsRes.data : []);
    } catch (err) {
      setHistoryError(
        err.response?.data?.detail
        || "Could not load your saved interviews. Retry when your connection is back.",
      );
    } finally {
      setLoadingHistory(false);
    }
  }, [backendUrl, user?.access_token]);

  useEffect(() => {
    if (user?.access_token) {
      loadHistory();
    } else {
      setHistoryList([]);
      setActiveSessions([]);
    }
  }, [user?.access_token, loadHistory]);

  const handleFileUpload = async (e) => {
    const selectedFile = e.target.files[0];
    if (!selectedFile) return;

    setResumeError("");
    setExtractedText("");
    setFile(selectedFile);
    setIsUploading(true);

    if (!user?.access_token) {
      setResumeError("Sign in to securely save resume context to your account.");
      setFile(null);
      setIsUploading(false);
      return;
    }

    const formData = new FormData();
    formData.append("file", selectedFile);

    try {
      const res = await axios.post(`${backendUrl}/upload-resume`, formData, {
        headers: {
          "Content-Type": "multipart/form-data",
          Authorization: `Bearer ${user.access_token}`,
        },
      });

      if (res.data.status === "success") {
        setExtractedText(res.data.extracted_text);
        setShowPreview(true);
      }
    } catch (err) {
      setResumeError(
        err.response?.data?.detail
        || "Could not analyze your resume. Check the file and connection, then retry.",
      );
      setFile(null);
    } finally {
      setIsUploading(false);
    }
  };

  const handleStart = async () => {
    setStartError("");
    if (!jobRole.trim()) {
      setStartError("Please enter or select the target job role.");
      return;
    }

    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) {
        const ctx = new AudioContext();
        if (ctx.state === "suspended") {
          ctx.resume();
        }
      }
    } catch {
      // Ignore audio context unlock failure
    }

    reset();
    setStarting(true);

    if (user?.access_token) {
      try {
        const params = new URLSearchParams(window.location.search);
        const assignmentId = params.get("assignment") || undefined;
        const res = await axios.post(
          `${backendUrl}/api/interview/sessions`,
          {
            interview_type: interviewType,
            job_role: jobRole.trim(),
            is_closed_book: Boolean(isClosedBook),
            assignment_id: assignmentId,
          },
          { headers: { Authorization: `Bearer ${user.access_token}` } },
        );
        const createdId = res.data.id;
        setActiveSessionId(createdId);
        params.set("session", createdId);
        navigate(`/interview?${params.toString()}`);
      } catch (err) {
        setStartError(err.response?.data?.detail || "Unable to start interview session.");
        setStarting(false);
      }
      return;
    }

    setActiveSessionId(null);
    setTimeout(() => {
      navigate(`/interview${window.location.search}`);
    }, 350);
  };

  return (
    <div className="landing">
      <div className="orb orb-1" />
      <div className="orb orb-2" />
      <div className="orb orb-3" />

      <nav className="navbar">
        <div className="logo">
          <span className="logo-icon">⚡</span> IntelliView Pro
        </div>
        <div className="nav-right">
          <ThemeToggle />
          {user?.role === "candidate" && (
            <>
              <Link className="btn-ghost btn-sm" to="/candidate">Dashboard</Link>
              <Link className="btn-ghost btn-sm" to="/candidate/reports">Report History</Link>
            </>
          )}
          <span className="badge">v2.0 Beta</span>
          {user ? (
            <div className="user-profile-nav">
              <img
                src={user.picture || "https://www.gravatar.com/avatar/00000000000000000000000000000000?d=mp&f=y"}
                alt="profile"
                className="profile-img"
              />
              <span className="profile-name">Hi, {user.given_name || user.name}</span>
              <button type="button" className="btn-signout" onClick={logout}>Sign Out</button>
            </div>
          ) : (
            <Link className="btn-signout" to="/candidate/login">Sign in</Link>
          )}
        </div>
      </nav>

      <main className="hero-container">
        <div className="hero-left">
          <h1 className="hero-title">
            Ace Your Next
            <br />
            <span className="gradient-text">Interview</span>
          </h1>
          <p className="hero-sub">
            The most realistic AI-driven interview simulator. Select your round,
            describe your role, and get real-time feedback on your performance.
          </p>

          {user && activeSessions.length > 0 && (
            <div className="history-section animate-fade-in">
              <h3 className="section-title">Resume Active Interview</h3>
              <div className="history-list">
                {activeSessions.slice(0, 3).map((sess) => (
                  <div key={sess.id} className="history-item">
                    <div className="history-meta">
                      <span className="history-type">
                        {sess.job_role} · {sess.interview_type.toUpperCase()}
                        {sess.is_closed_book ? " · Closed-book" : ""}
                      </span>
                      <span className="history-date">
                        Last saved {new Date((sess.draft_updated_at || sess.updated_at) * 1000).toLocaleString()}
                      </span>
                    </div>
                    <Link
                      className="btn-accent btn-sm"
                      to={`/interview?session=${encodeURIComponent(sess.id)}`}
                    >
                      Resume interview
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}

          {user && historyList.length > 0 && (
            <div className="history-section animate-fade-in">
              <div className="history-section-header">
                <h3 className="section-title">Completed Final Reports</h3>
                <Link className="history-all-link" to="/candidate/reports">Report History →</Link>
              </div>
              <div className="history-list">
                {historyList.slice(0, 3).map((rep) => {
                  const date = new Date((rep.completed_at || rep.created_at) * 1000).toLocaleDateString();
                  return (
                    <Link
                      key={rep.id}
                      to={`/report?session=${encodeURIComponent(rep.id)}&view=1`}
                      className="history-item history-item-link"
                    >
                      <div className="history-meta">
                        <span className="history-type">
                          {rep.job_role || "Interview"} · {rep.session_type.toUpperCase()} Round
                        </span>
                        <span className="history-date">Completed {date}</span>
                      </div>
                      <div className="history-score">
                        Score: <span className="score-val">{rep.overall_score ?? "N/A"}/100</span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
          {user && loadingHistory && <p className="input-hint">Loading interview history…</p>}
          {user && historyError && (
            <div className="history-error-box" role="alert">
              <p>{historyError}</p>
              <button type="button" className="btn-ghost btn-sm" onClick={loadHistory}>Retry</button>
            </div>
          )}
        </div>

        <div className="hero-right">
          <div className="setup-card">
            <div className="form-group">
              <label className="form-label">
                Personalize with Resume{" "}
                <span className="optional">(Recommended)</span>
              </label>
              <div
                className={`upload-zone ${file ? "file-selected" : ""} ${isUploading ? "uploading" : ""}`}
              >
                <input
                  type="file"
                  id="resume-input"
                  hidden
                  accept=".pdf,.docx,.txt"
                  onChange={handleFileUpload}
                  disabled={isUploading || !user?.access_token}
                />
                <label htmlFor="resume-input" className="upload-label">
                  {isUploading ? (
                    <span className="upload-loading-text">
                      <span className="spinner-sm" /> Processing RAG Knowledge...
                    </span>
                  ) : file ? (
                    <span className="file-name-display">
                      📄 {file.name} (Stored in Vector DB)
                    </span>
                  ) : !user?.access_token ? (
                    "Sign in to securely save resume personalization"
                  ) : (
                    "📤 Click to upload Resume for Personalized Q&A"
                  )}
                </label>
              </div>
              {extractedText && (
                <p className="input-hint success">
                  ✓ Knowledge base updated with your experience.
                </p>
              )}
              {resumeError && <p className="form-error" role="alert">{resumeError}</p>}
              {!user?.access_token && (
                <p className="input-hint">Sign in to securely save resume personalization.</p>
              )}
            </div>

            <div className="form-group">
              <label className="form-label">Select Interview Path</label>
              <div className="toggle-group">
                <button
                  type="button"
                  className={`toggle-btn ${interviewType === "hr" ? "active" : ""}`}
                  onClick={() => handleTypeChange("hr")}
                >
                  <span className="icon">👤</span>
                  <div className="btn-txt">
                    <strong>HR Round</strong>
                    <span>Behavioral &amp; Cultural</span>
                  </div>
                </button>
                <button
                  type="button"
                  className={`toggle-btn ${interviewType === "technical" ? "active" : ""}`}
                  onClick={() => handleTypeChange("technical")}
                >
                  <span className="icon">💻</span>
                  <div className="btn-txt">
                    <strong>Technical</strong>
                    <span>Coding &amp; Architecture</span>
                  </div>
                </button>
              </div>
            </div>

            <div className="form-group">
              <label className="closed-book-toggle">
                <input
                  type="checkbox"
                  checked={isClosedBook}
                  onChange={(e) => setIsClosedBook(e.target.checked)}
                />
                <span>
                  <strong>Closed-book round</strong>
                  <small>Records a notice if this tab stays hidden for more than 10 seconds during the active round.</small>
                </span>
              </label>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="target-job-role">Target Job Role</label>
              <div className="role-suggestions">
                {PRESET_ROLES.map((role) => (
                  <button
                    key={role}
                    type="button"
                    className={`role-chip ${jobRole === role ? "active" : ""}`}
                    onClick={() => setJobRole(role)}
                  >
                    {role}
                  </button>
                ))}
              </div>

              <input
                id="target-job-role"
                className="text-input"
                type="text"
                value={jobRole}
                onChange={(e) => setJobRole(e.target.value)}
                placeholder="Or type a custom role..."
              />
            </div>

            {interviewType === "technical" && (
              <div className="form-group animate-fade-in">
                <label className="form-label" htmlFor="lm-studio-url">
                  Local AI Analysis <span className="optional">(LM Studio)</span>
                </label>
                <input
                  id="lm-studio-url"
                  className="text-input"
                  type="text"
                  value={lmStudioUrl}
                  onChange={(e) => setLmStudioUrl(e.target.value)}
                  placeholder="http://localhost:1234"
                />
                <p className="input-hint">
                  Enable local Phi-3 or Llama for real-time code critiques.
                </p>
              </div>
            )}

            {startError && <p className="form-error" role="alert">{startError}</p>}

            <button
              type="button"
              className={`btn-primary ${starting ? "loading" : ""}`}
              onClick={handleStart}
              disabled={starting || isUploading}
            >
              {starting ? (
                <>
                  <span className="spinner-sm" /> Initializing AI...
                </>
              ) : (
                "Start Interview →"
              )}
            </button>
          </div>
        </div>
      </main>

      {showPreview && (
        <ResumePreview
          text={extractedText}
          onConfirm={() => setShowPreview(false)}
          onCancel={() => {
            setShowPreview(false);
            setFile(null);
            setExtractedText("");
          }}
        />
      )}

      <footer className="landing-footer">
        <p>Your completed reports and active drafts are saved to your authenticated account.</p>
      </footer>
    </div>
  );
}
