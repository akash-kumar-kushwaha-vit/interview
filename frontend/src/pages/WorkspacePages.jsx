import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { useInterview } from "../store/interviewStore";
import ThemeToggle from "../components/ThemeToggle";
import "../styles/Workspace.css";

function useWorkspaceApi() {
  const { backendUrl, user } = useInterview();
  const headers = useMemo(
    () => ({ Authorization: `Bearer ${user?.access_token || ""}` }),
    [user?.access_token],
  );
  return { backendUrl, headers };
}

function WorkspaceHeader({ workspace, title, description }) {
  const { user, logout } = useInterview();
  const navigate = useNavigate();
  return (
    <header className="dashboard-header">
      <Link to={workspace === "company" ? "/company" : "/candidate"} className="brand-link">
        <span className="workspace-brand-mark" aria-hidden="true">IV</span>
        <span>IntelliView Pro</span>
      </Link>
      <div className="header-account">
        <span>{user?.name || user?.email}</span>
        <ThemeToggle />
        <button
          type="button"
          className="btn-ghost"
          onClick={() => {
            logout();
            navigate("/", { replace: true });
          }}
        >
          Sign out
        </button>
      </div>
      <div className="dashboard-heading">
        <p className="eyebrow">{workspace === "company" ? "Company workspace" : "Candidate workspace"}</p>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
    </header>
  );
}

function DashboardPage({ children, workspace, title, description }) {
  return (
    <main className="dashboard-page">
      <WorkspaceHeader workspace={workspace} title={title} description={description} />
      <section className="dashboard-content">{children}</section>
    </main>
  );
}

function formatDuration(minutes) {
  return minutes ? `${minutes} minutes` : "Not specified";
}

export function CompanyDashboard() {
  const { backendUrl, headers } = useWorkspaceApi();
  const navigate = useNavigate();
  const [assessments, setAssessments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState({ title: "", description: "" });
  const [assignmentAssessmentId, setAssignmentAssessmentId] = useState(null);
  const [candidateEmail, setCandidateEmail] = useState("");
  const [assignmentMessage, setAssignmentMessage] = useState("");
  const [invitationToken, setInvitationToken] = useState("");
  const [invitationError, setInvitationError] = useState("");
  const [creatingInvitation, setCreatingInvitation] = useState(false);

  const loadAssessments = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await axios.get(`${backendUrl}/api/workspaces/assessments`, { headers });
      setAssessments(response.data);
    } catch (requestError) {
      setError(requestError.response?.data?.detail || "Unable to load assessments.");
    } finally {
      setLoading(false);
    }
  }, [backendUrl, headers]);

  useEffect(() => {
    loadAssessments();
  }, [loadAssessments]);

  const saveAssessment = async (event) => {
    event.preventDefault();
    if (saving) return;
    if (!form.title.trim() || !form.description.trim()) {
      setFormError("Add both a title and description to save this draft.");
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      const response = await axios.post(`${backendUrl}/api/workspaces/assessments`, form, { headers });
      setForm({ title: "", description: "" });
      setShowForm(false);
      await loadAssessments();
      navigate(`/company/assessments/${response.data.id}`);
    } catch (requestError) {
      setFormError(requestError.response?.data?.detail || "Unable to save this draft.");
    } finally {
      setSaving(false);
    }
  };

  const createInvitation = async () => {
    if (creatingInvitation) return;
    setCreatingInvitation(true);
    setInvitationError("");
    try {
      const response = await axios.post(
        `${backendUrl}/api/workspaces/companies/invitations`,
        {},
        { headers },
      );
      setInvitationToken(response.data.token);
    } catch (requestError) {
      setInvitationError(requestError.response?.data?.detail || "Unable to create an invitation.");
    } finally {
      setCreatingInvitation(false);
    }
  };

  const assignAssessment = async (event, assessmentId) => {
    event.preventDefault();
    setAssignmentMessage("");
    try {
      await axios.post(
        `${backendUrl}/api/workspaces/assessments/${assessmentId}/assignments`,
        { candidate_email: candidateEmail },
        { headers },
      );
      setAssignmentMessage("Test assigned to the candidate.");
      setCandidateEmail("");
      setAssignmentAssessmentId(null);
    } catch (requestError) {
      setAssignmentMessage(requestError.response?.data?.detail || "Unable to assign this test.");
    }
  };

  return (
    <DashboardPage
      workspace="company"
      title="Assessments"
      description="Create and manage the tests for your company."
    >
      <div className="section-toolbar">
        <h2>Your assessments</h2>
        <div className="toolbar-actions">
          <button className="btn-ghost" type="button" onClick={createInvitation} disabled={creatingInvitation}>
            {creatingInvitation ? "Creating invitation…" : "Invite a teammate"}
          </button>
          <Link className="btn-ghost" to="/company/submissions">Review submissions</Link>
          <button
            className="btn-primary create-button"
            type="button"
            onClick={() => {
              setForm({ title: "", description: "" });
              setShowForm(true);
            }}
          >
            Create assessment
          </button>
        </div>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {invitationError && <p className="form-error" role="alert">{invitationError}</p>}
      {invitationToken && (
        <section className="invitation-panel" aria-labelledby="invitation-title">
          <div className="form-panel-heading">
            <h2 id="invitation-title">Company invitation</h2>
            <button type="button" className="text-button" onClick={() => setInvitationToken("")}>Dismiss</button>
          </div>
          <p>Share this one-time code with the teammate you want to add. It expires in 7 days.</p>
          <code>{invitationToken}</code>
        </section>
      )}
      {showForm && (
        <section className="assessment-form-panel" aria-labelledby="create-assessment-title">
          <div className="form-panel-heading">
            <h2 id="create-assessment-title">
              Create an assessment draft
            </h2>
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setShowForm(false);
              }}
            >
              Cancel
            </button>
          </div>
          <form className="assessment-form" onSubmit={saveAssessment}>
            <div className="form-group">
              <label className="form-label" htmlFor="assessment-title">Title</label>
              <input
                autoFocus
                className="text-input"
                id="assessment-title"
                maxLength={200}
                value={form.title}
                onChange={(event) => setForm({ ...form, title: event.target.value })}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="assessment-description">Description</label>
              <textarea
                className="text-input assessment-description"
                id="assessment-description"
                maxLength={10000}
                rows={4}
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
                required
              />
            </div>
            {formError && <p className="form-error" role="alert">{formError}</p>}
            <button className="btn-primary save-button" type="submit" disabled={saving}>
              {saving ? "Saving draft…" : "Save draft"}
            </button>
          </form>
        </section>
      )}
      {loading ? (
        <p className="workspace-message" role="status">Loading assessments…</p>
      ) : assessments.length === 0 ? (
        <div className="workspace-empty">
          <h3>No assessments yet</h3>
          <p>Create your first assessment to start building your company’s test library.</p>
        </div>
      ) : (
        <div className="assessment-list">
          {assessments.map((assessment) => (
            <article className="workspace-row" key={assessment.id}>
              <div className="row-main">
                <h3>{assessment.title}</h3>
                <p>{assessment.description}</p>
                <span className="row-detail">Duration: {formatDuration(assessment.duration_minutes)}</span>
              </div>
              <div className="row-actions">
                <span className={`status-badge status-${assessment.status}`}>{assessment.status}</span>
                  {assessment.status === "draft" && (
                    <Link className="btn-ghost" to={`/company/assessments/${assessment.id}`}>
                      Continue building
                    </Link>
                  )}
                  {assessment.status === "published" && assessment.coding_enabled && (
                    <button
                      className="btn-ghost"
                      type="button"
                      onClick={() => {
                        setAssignmentMessage("");
                        setAssignmentAssessmentId(
                          assignmentAssessmentId === assessment.id ? null : assessment.id,
                        );
                      }}
                    >
                      Assign test
                    </button>
                  )}
                  {assessment.status === "published" && !assessment.coding_enabled && (
                    <span className="row-detail">Legacy assessment · create a coding draft to assign</span>
                  )}
              </div>
                {assignmentAssessmentId === assessment.id && (
                  <form
                    className="row-assignment-form"
                    onSubmit={(event) => assignAssessment(event, assessment.id)}
                  >
                    <label className="form-label" htmlFor={`candidate-email-${assessment.id}`}>
                      Candidate account email
                    </label>
                    <div className="invite-input-row">
                      <input
                        className="text-input"
                        id={`candidate-email-${assessment.id}`}
                        type="email"
                        value={candidateEmail}
                        onChange={(event) => setCandidateEmail(event.target.value)}
                        required
                      />
                      <button className="btn-ghost" type="submit">Assign</button>
                    </div>
                  </form>
                )}
            </article>
          ))}
        </div>
      )}
      {assignmentMessage && <p className="workspace-message" role="status">{assignmentMessage}</p>}
    </DashboardPage>
  );
}

export function CompanySetupPage() {
  const { backendUrl, headers } = useWorkspaceApi();
  const { setUser, user } = useInterview();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const createWorkspace = async (event) => {
    event.preventDefault();
    if (loading) return;
    if (!name.trim()) {
      setError("Enter your company name.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const response = await axios.post(
        `${backendUrl}/api/workspaces/companies`,
        { name },
        { headers },
      );
      const updatedUser = { ...user, ...response.data };
      setUser(updatedUser);
      localStorage.setItem("openmock_user", JSON.stringify(updatedUser));
      navigate("/company", { replace: true });
    } catch (requestError) {
      setError(requestError.response?.data?.detail || "Unable to create the company workspace.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <DashboardPage
      workspace="candidate"
      title="Set up a company workspace"
      description="This account will become a company recruiter only after you confirm setup."
    >
      <section className="assessment-form-panel setup-panel">
        <form className="assessment-form" onSubmit={createWorkspace}>
          <div className="form-group">
            <label className="form-label" htmlFor="company-name">Company name</label>
            <input
              autoFocus
              className="text-input"
              id="company-name"
              maxLength={120}
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
            />
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" className="btn-primary save-button" disabled={loading}>
            {loading ? "Creating workspace…" : "Create company workspace"}
          </button>
          <Link className="back-link" to="/candidate">Back to candidate workspace</Link>
        </form>
      </section>
    </DashboardPage>
  );
}

export function CandidateDashboard() {
  const { backendUrl, headers } = useWorkspaceApi();
  const { setUser, user } = useInterview();
  const [assignments, setAssignments] = useState([]);
  const [activeInterviews, setActiveInterviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [invite, setInvite] = useState("");
  const [inviteError, setInviteError] = useState("");
  const [joining, setJoining] = useState(false);
  const [submission, setSubmission] = useState(null);
  const navigate = useNavigate();

  const loadAssignments = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [assignmentsRes, activeRes] = await Promise.all([
        axios.get(`${backendUrl}/api/workspaces/assignments`, { headers }),
        axios.get(`${backendUrl}/api/interview/sessions`, { headers }).catch(() => ({ data: [] })),
      ]);
      setAssignments(assignmentsRes.data);
      setActiveInterviews(Array.isArray(activeRes.data) ? activeRes.data : []);
    } catch (requestError) {
      setError(requestError.response?.data?.detail || "Unable to load assigned tests.");
    } finally {
      setLoading(false);
    }
  }, [backendUrl, headers]);

  useEffect(() => {
    loadAssignments();
  }, [loadAssignments]);

  const joinCompany = async (event) => {
    event.preventDefault();
    if (joining) return;
    setJoining(true);
    setInviteError("");
    try {
      const response = await axios.post(
        `${backendUrl}/api/workspaces/companies/join`,
        { token: invite.trim() },
        { headers },
      );
      const updatedUser = { ...user, ...response.data };
      setUser(updatedUser);
      localStorage.setItem("openmock_user", JSON.stringify(updatedUser));
      navigate("/company", { replace: true });
    } catch (requestError) {
      setInviteError(requestError.response?.data?.detail || "Unable to use this invitation.");
    } finally {
      setJoining(false);
    }
  };

  const openAssignment = async (assignment) => {
    if (assignment.status === "submitted") {
      setError("");
      try {
        const response = await axios.get(
          `${backendUrl}/api/workspaces/assignments/${assignment.id}/${assignment.coding_enabled ? "coding" : "submission"}`,
          { headers },
        );
        setSubmission(assignment.coding_enabled
          ? {
            title: response.data.title,
            company: response.data.company,
            submission: response.data.submission,
          }
          : response.data);
      } catch (requestError) {
        setError(requestError.response?.data?.detail || "Unable to view the submission.");
      }
      return;
    }
    if (!assignment.coding_enabled) {
      if (assignment.status === "assigned") {
        try {
          await axios.post(`${backendUrl}/api/workspaces/assignments/${assignment.id}/start`, {}, { headers });
        } catch (requestError) {
          setError(requestError.response?.data?.detail || "Unable to start this test.");
          return;
        }
      }
      navigate(`/practice?assignment=${encodeURIComponent(assignment.id)}`);
      return;
    }
    navigate(`/candidate/assignments/${encodeURIComponent(assignment.id)}`);
  };

  return (
    <DashboardPage
      workspace="candidate"
      title="Your assigned tests"
      description="Tests assigned to your account appear here."
    >
      <div className="section-toolbar">
        <h2>Interview &amp; assessments</h2>
        <div className="toolbar-actions">
          <Link className="btn-ghost" to="/candidate/reports">Report history</Link>
          <Link className="btn-primary create-button" to="/practice">Practice interview</Link>
        </div>
      </div>
      {activeInterviews.length > 0 && (
        <section className="history-block" aria-labelledby="candidate-resume-title">
          <div className="history-block-heading">
            <h2 id="candidate-resume-title">Active interview in progress</h2>
            <p>Pick up where you left off with your latest saved answer and code draft.</p>
          </div>
          <div className="assignment-list">
            {activeInterviews.map((session) => (
              <article className="workspace-row" key={session.id}>
                <div className="row-main">
                  <h3>{session.job_role} · {session.interview_type === "technical" ? "Technical Round" : "HR Round"}</h3>
                  <p>{session.is_closed_book ? "Closed-book round" : "Standard interview round"}</p>
                </div>
                <div className="row-actions">
                  <span className="status-badge status-in_progress">In progress</span>
                  <Link className="btn-primary resume-button" to={`/interview?session=${encodeURIComponent(session.id)}`}>
                    Resume interview
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      {loading ? (
        <p className="workspace-message" role="status">Loading assigned tests…</p>
      ) : assignments.length === 0 ? (
        <div className="workspace-empty">
          <h2>No tests assigned yet</h2>
          <p>When a company assigns you a test, it will appear here with its instructions and due details.</p>
        </div>
      ) : (
        <div className="assignment-list">
          {assignments.map((assignment) => (
            <article className="workspace-row assignment-row" key={assignment.id}>
              <div className="row-main">
                <h2>{assignment.title}</h2>
                <p>{assignment.company}</p>
                <span className="row-detail">Duration: {formatDuration(assignment.duration_minutes)}</span>
              </div>
              <div className="row-actions">
                <span className={`status-badge status-${assignment.status}`}>{assignment.status.replace("_", " ")}</span>
                <button className="btn-ghost" type="button" onClick={() => openAssignment(assignment)}>
                  {assignment.status === "assigned" ? "Start" : assignment.status === "in_progress" ? "Continue" : "View submission"}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      {submission && (
        <section className="submission-panel" aria-labelledby="submission-title">
          <div className="form-panel-heading">
            <h2 id="submission-title">{submission.title} · Submission</h2>
            <button className="text-button" type="button" onClick={() => setSubmission(null)}>Close</button>
          </div>
          <p>{submission.company} · Submitted</p>
          {submission.submission?.total_score !== undefined ? (
            <p>Your assessment score: <strong>{submission.submission.total_score}%</strong></p>
          ) : (
            <>
              <p>{submission.description}</p>
              {submission.submission?.executive_summary?.performance && (
                <p>{submission.submission.executive_summary.performance}</p>
              )}
            </>
          )}
        </section>
      )}
      <section className="onboarding-panel">
        <h2>Hiring for a company?</h2>
        <p>Set up a separate company workspace or join one with an invitation.</p>
        <div className="onboarding-actions">
          <Link className="btn-ghost" to="/company/setup">Set up company workspace</Link>
          <form className="invite-form" onSubmit={joinCompany}>
            <label className="form-label" htmlFor="company-invitation">Join with invitation</label>
            <div className="invite-input-row">
              <input
                id="company-invitation"
                className="text-input"
                value={invite}
                onChange={(event) => setInvite(event.target.value)}
                placeholder="Invitation code"
                required
              />
              <button className="btn-ghost" type="submit" disabled={joining || !invite.trim()}>
                {joining ? "Joining…" : "Join"}
              </button>
            </div>
            {inviteError && <p className="field-error" role="alert">{inviteError}</p>}
          </form>
        </div>
      </section>
    </DashboardPage>
  );
}
