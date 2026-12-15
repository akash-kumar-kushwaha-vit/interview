// App.jsx
import { useEffect, useState } from "react";
import axios from "axios";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { InterviewProvider, useInterview } from "./store/interviewStore";
import EntryPage from "./pages/EntryPage";
import AuthPage from "./pages/AuthPage";
import LandingPage from "./pages/LandingPage";
import InterviewPage from "./pages/InterviewPage";
import ReportPage from "./pages/ReportPage";
import ReportHistoryPage from "./pages/ReportHistoryPage";
import {
  CandidateDashboard,
  CompanyDashboard,
  CompanySetupPage,
} from "./pages/WorkspacePages";
import {
  AssessmentBuilderPage,
  CandidateCodingWorkspace,
  CompanySubmissionDetailPage,
  CompanySubmissionsPage,
} from "./pages/CodingAssessmentPages";

function RequireRole({ role, children }) {
  const { backendUrl, user, setUser, logout } = useInterview();
  const location = useLocation();
  const [verifiedFor, setVerifiedFor] = useState(null);
  const [verifiedToken, setVerifiedToken] = useState(null);
  const [identity, setIdentity] = useState(null);
  const [verificationError, setVerificationError] = useState("");
  const [retryCount, setRetryCount] = useState(0);
  const token = user?.access_token;

  useEffect(() => {
    let active = true;
    if (!token) return () => { active = false; };
    axios.get(`${backendUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then((response) => {
      if (!active) return;
      const verifiedUser = { ...response.data, access_token: token };
      setUser(verifiedUser);
      localStorage.setItem("openmock_user", JSON.stringify(verifiedUser));
      setIdentity(response.data);
      setVerificationError("");
      setVerifiedFor(location.pathname);
      setVerifiedToken(token);
    }).catch((requestError) => {
      if (!active) return;
      setIdentity(null);
      setVerifiedFor(location.pathname);
      setVerifiedToken(token);
      if (requestError.response?.status === 401) {
        setVerificationError("");
        logout();
        return;
      }
      setVerificationError("We couldn’t verify your sign-in. Check your connection and retry.");
    });
    return () => { active = false; };
  }, [backendUrl, token, location.pathname, logout, setUser, retryCount]);

  if (!token) {
    return <Navigate to={role === "recruiter" ? "/company/login" : "/candidate/login"} replace />;
  }
  if (verifiedFor !== location.pathname || verifiedToken !== token) {
    return <main className="workspace-loading" role="status">Checking your sign-in…</main>;
  }
  if (verificationError) {
    return (
      <main className="workspace-loading">
        <section className="interview-state-card" role="alert">
          <h1>Can’t verify your sign-in</h1>
          <p>{verificationError}</p>
          <button type="button" className="btn-primary" onClick={() => setRetryCount((count) => count + 1)}>
            Retry
          </button>
        </section>
      </main>
    );
  }
  if (!identity) {
    return <Navigate to={role === "recruiter" ? "/company/login" : "/candidate/login"} replace />;
  }
  if (identity.role !== role) {
    return <Navigate to={identity.role === "recruiter" ? "/company" : "/candidate"} replace />;
  }
  return children;
}

export default function App() {
  return (
    <InterviewProvider>
      <Routes>
        <Route path="/" element={<EntryPage />} />
        <Route path="/candidate/login" element={<AuthPage workspace="candidate" />} />
        <Route path="/company/login" element={<AuthPage workspace="company" />} />
        <Route path="/candidate" element={<RequireRole role="candidate"><CandidateDashboard /></RequireRole>} />
        <Route path="/candidate/reports" element={<RequireRole role="candidate"><ReportHistoryPage /></RequireRole>} />
        <Route path="/reports" element={<Navigate to="/candidate/reports" replace />} />
        <Route path="/candidate/assignments/:assignmentId" element={<RequireRole role="candidate"><CandidateCodingWorkspace /></RequireRole>} />
        <Route path="/company" element={<RequireRole role="recruiter"><CompanyDashboard /></RequireRole>} />
        <Route path="/company/assessments/:assessmentId" element={<RequireRole role="recruiter"><AssessmentBuilderPage /></RequireRole>} />
        <Route path="/company/submissions" element={<RequireRole role="recruiter"><CompanySubmissionsPage /></RequireRole>} />
        <Route path="/company/submissions/:assignmentId" element={<RequireRole role="recruiter"><CompanySubmissionDetailPage /></RequireRole>} />
        <Route path="/company/setup" element={<RequireRole role="candidate"><CompanySetupPage /></RequireRole>} />
        <Route path="/practice" element={<LandingPage />} />
        <Route path="/interview" element={<InterviewPage />} />
        <Route path="/report" element={<ReportPage />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    </InterviewProvider>
  );
}
