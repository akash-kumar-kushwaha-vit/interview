import { Routes, Route, Navigate } from "react-router-dom";
import { MotionConfig } from "motion/react";
import { Toaster } from "sonner";
import { InterviewProvider, useInterview } from "./store/interviewStore";
import {
  AdminRoute,
  ApprovedCompanyRoute,
  CandidateRoute,
  CompanyRoute,
  PublicOnlyRoute,
} from "./components/auth/RouteGuards";
import EntryPage from "./pages/EntryPage";
import { AboutPage, ContactPage, FeaturesPage } from "./pages/PublicInfoPages";
import AuthPage from "./pages/AuthPage";
import CompanyRegisterPage from "./pages/CompanyRegisterPage";
import { ForgotPasswordPage, ResetPasswordPage } from "./pages/ForgotResetPasswordPage";
import LandingPage from "./pages/LandingPage";
import InterviewPage from "./pages/InterviewPage";
import ReportPage from "./pages/ReportPage";
import ReportHistoryPage from "./pages/ReportHistoryPage";
import { CandidateDashboard, CompanyDashboard } from "./pages/WorkspacePages";
import {
  CandidateAssessmentsPage,
  CandidateCodingPracticePage,
  CandidateInterviewsPage,
  CandidateProfilePage,
  CandidateResumePage,
  CandidateSettingsPage,
} from "./pages/candidate/CandidateSectionPages";
import {
  CompanyAnalyticsPage,
  CompanyAssessmentsPage,
  CompanyCandidatesPage,
  CompanyCreateAssessmentPage,
  CompanyInterviewsPage,
  CompanyProfilePage,
  CompanyQuestionBankPage,
  CompanySettingsPage,
} from "./pages/company/CompanySectionPages";
import CompanyVerificationPage from "./pages/company/CompanyVerificationPage";
import {
  AssessmentBuilderPage,
  CandidateCodingWorkspace,
  CompanySubmissionDetailPage,
  CompanySubmissionsPage,
} from "./pages/CodingAssessmentPages";
import { AdminAnalyticsPage, AdminDashboardPage } from "./pages/admin/AdminDashboardPage";
import AdminCompaniesPage from "./pages/admin/AdminCompaniesPage";
import AdminCandidatesPage from "./pages/admin/AdminCandidatesPage";
import {
  AdminAssessmentsPage,
  AdminAuditLogsPage,
  AdminInterviewsPage,
  AdminNotificationsPage,
  AdminProctoringPage,
  AdminReportsPage,
  AdminProfilePage,
  AdminQuestionsPage,
  AdminSecurityPage,
  AdminSettingsPage,
  AdminSubmissionsPage,
  AdminSupportPage,
} from "./pages/admin/AdminOperationsPages";

function ThemeToaster() {
  const { theme } = useInterview();
  return <Toaster position="top-right" richColors theme={theme} closeButton />;
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <InterviewProvider>
        <ThemeToaster />
        <Routes>
          {/* Public Informational Routes */}
          <Route path="/" element={<EntryPage />} />
          <Route path="/features" element={<FeaturesPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/contact" element={<ContactPage />} />

          {/* Candidate Authentication Routes */}
          <Route path="/candidate/login" element={<PublicOnlyRoute><AuthPage portal="candidate" mode="login" /></PublicOnlyRoute>} />
          <Route path="/candidate/register" element={<PublicOnlyRoute><AuthPage portal="candidate" mode="register" /></PublicOnlyRoute>} />
          <Route path="/candidate/forgot-password" element={<PublicOnlyRoute><ForgotPasswordPage portal="candidate" /></PublicOnlyRoute>} />
          <Route path="/candidate/reset-password" element={<PublicOnlyRoute><ResetPasswordPage portal="candidate" /></PublicOnlyRoute>} />

          {/* Company Authentication Routes */}
          <Route path="/company/login" element={<PublicOnlyRoute><AuthPage portal="company" mode="login" /></PublicOnlyRoute>} />
          <Route path="/company/register" element={<PublicOnlyRoute><CompanyRegisterPage /></PublicOnlyRoute>} />
          <Route path="/company/forgot-password" element={<PublicOnlyRoute><ForgotPasswordPage portal="company" /></PublicOnlyRoute>} />
          <Route path="/company/reset-password" element={<PublicOnlyRoute><ResetPasswordPage portal="company" /></PublicOnlyRoute>} />

          {/* Admin Authentication Route (No public registration) */}
          <Route path="/admin/login" element={<PublicOnlyRoute><AuthPage portal="admin" mode="login" /></PublicOnlyRoute>} />

          {/* Dedicated Candidate Portal Routes */}
          <Route path="/candidate" element={<Navigate to="/candidate/dashboard" replace />} />
          <Route path="/candidate/dashboard" element={<CandidateRoute><CandidateDashboard /></CandidateRoute>} />
          <Route path="/candidate/interviews" element={<CandidateRoute><CandidateInterviewsPage /></CandidateRoute>} />
          <Route path="/candidate/assessments" element={<CandidateRoute><CandidateAssessmentsPage /></CandidateRoute>} />
          <Route path="/candidate/coding" element={<CandidateRoute><CandidateCodingPracticePage /></CandidateRoute>} />
          <Route path="/candidate/resume" element={<CandidateRoute><CandidateResumePage /></CandidateRoute>} />
          <Route path="/candidate/reports" element={<CandidateRoute><ReportHistoryPage /></CandidateRoute>} />
          <Route path="/candidate/profile" element={<CandidateRoute><CandidateProfilePage /></CandidateRoute>} />
          <Route path="/candidate/settings" element={<CandidateRoute><CandidateSettingsPage /></CandidateRoute>} />
          <Route path="/candidate/assignments/:assignmentId" element={<CandidateRoute><CandidateCodingWorkspace /></CandidateRoute>} />
          <Route path="/reports" element={<Navigate to="/candidate/reports" replace />} />
          <Route path="/practice" element={<CandidateRoute><LandingPage /></CandidateRoute>} />
          <Route path="/interview" element={<CandidateRoute><InterviewPage /></CandidateRoute>} />
          <Route path="/report" element={<CandidateRoute><ReportPage /></CandidateRoute>} />

          {/* Company Verification Status Route (Pending / Rejected Companies) */}
          <Route path="/company/verification" element={<CompanyRoute><CompanyVerificationPage /></CompanyRoute>} />

          {/* Dedicated Approved Company Portal Routes */}
          <Route path="/company" element={<Navigate to="/company/dashboard" replace />} />
          <Route path="/company/setup" element={<Navigate to="/company/register" replace />} />
          <Route path="/company/dashboard" element={<ApprovedCompanyRoute><CompanyDashboard /></ApprovedCompanyRoute>} />
          <Route path="/company/create-assessment" element={<ApprovedCompanyRoute><CompanyCreateAssessmentPage /></ApprovedCompanyRoute>} />
          <Route path="/company/assessments" element={<ApprovedCompanyRoute><CompanyAssessmentsPage /></ApprovedCompanyRoute>} />
          <Route path="/company/assessments/:assessmentId" element={<ApprovedCompanyRoute><AssessmentBuilderPage /></ApprovedCompanyRoute>} />
          <Route path="/company/questions" element={<ApprovedCompanyRoute><CompanyQuestionBankPage /></ApprovedCompanyRoute>} />
          <Route path="/company/candidates" element={<ApprovedCompanyRoute><CompanyCandidatesPage /></ApprovedCompanyRoute>} />
          <Route path="/company/interviews" element={<ApprovedCompanyRoute><CompanyInterviewsPage /></ApprovedCompanyRoute>} />
          <Route path="/company/reports" element={<ApprovedCompanyRoute><CompanySubmissionsPage /></ApprovedCompanyRoute>} />
          <Route path="/company/submissions" element={<ApprovedCompanyRoute><CompanySubmissionsPage /></ApprovedCompanyRoute>} />
          <Route path="/company/submissions/:assignmentId" element={<ApprovedCompanyRoute><CompanySubmissionDetailPage /></ApprovedCompanyRoute>} />
          <Route path="/company/analytics" element={<ApprovedCompanyRoute><CompanyAnalyticsPage /></ApprovedCompanyRoute>} />
          <Route path="/company/profile" element={<ApprovedCompanyRoute><CompanyProfilePage /></ApprovedCompanyRoute>} />
          <Route path="/company/settings" element={<ApprovedCompanyRoute><CompanySettingsPage /></ApprovedCompanyRoute>} />

          {/* Dedicated Admin Portal Routes */}
          <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
          <Route path="/admin/dashboard" element={<AdminRoute><AdminDashboardPage /></AdminRoute>} />
          <Route path="/admin/analytics" element={<AdminRoute><AdminAnalyticsPage /></AdminRoute>} />
          <Route path="/admin/candidates" element={<AdminRoute><AdminCandidatesPage /></AdminRoute>} />
          <Route path="/admin/companies" element={<AdminRoute><AdminCompaniesPage mode="all" /></AdminRoute>} />
          <Route path="/admin/approvals" element={<AdminRoute><AdminCompaniesPage mode="approvals" /></AdminRoute>} />
          <Route path="/admin/suspended" element={<AdminRoute><AdminCompaniesPage mode="suspended" /></AdminRoute>} />
          <Route path="/admin/assessments" element={<AdminRoute><AdminAssessmentsPage /></AdminRoute>} />
          <Route path="/admin/interviews" element={<AdminRoute><AdminInterviewsPage /></AdminRoute>} />
          <Route path="/admin/questions" element={<AdminRoute><AdminQuestionsPage /></AdminRoute>} />
          <Route path="/admin/submissions" element={<AdminRoute><AdminSubmissionsPage /></AdminRoute>} />
          <Route path="/admin/reports" element={<AdminRoute><AdminReportsPage /></AdminRoute>} />
          <Route path="/admin/proctoring" element={<AdminRoute><AdminProctoringPage /></AdminRoute>} />
          <Route path="/admin/violations" element={<AdminRoute><AdminProctoringPage violationsOnly /></AdminRoute>} />
          <Route path="/admin/activity" element={<AdminRoute><AdminAuditLogsPage /></AdminRoute>} />
          <Route path="/admin/audit-logs" element={<AdminRoute><AdminAuditLogsPage /></AdminRoute>} />
          <Route path="/admin/notifications" element={<AdminRoute><AdminNotificationsPage /></AdminRoute>} />
          <Route path="/admin/support" element={<AdminRoute><AdminSupportPage /></AdminRoute>} />
          <Route path="/admin/settings" element={<AdminRoute><AdminSettingsPage /></AdminRoute>} />
          <Route path="/admin/profile" element={<AdminRoute><AdminProfilePage /></AdminRoute>} />
          <Route path="/admin/security" element={<AdminRoute><AdminSecurityPage /></AdminRoute>} />

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </InterviewProvider>
    </MotionConfig>
  );
}
