import DashboardLayout from "../ui/DashboardLayout";

export function CandidateLayout({ breadcrumbs = [], navActions = null, children }) {
  return (
    <DashboardLayout workspace="candidate" breadcrumbs={breadcrumbs} navActions={navActions}>
      {children}
    </DashboardLayout>
  );
}

export function CompanyLayout({ breadcrumbs = [], navActions = null, children }) {
  return (
    <DashboardLayout workspace="company" breadcrumbs={breadcrumbs} navActions={navActions}>
      {children}
    </DashboardLayout>
  );
}

export function AdminLayout({ breadcrumbs = [], navActions = null, children }) {
  return (
    <DashboardLayout workspace="admin" breadcrumbs={breadcrumbs} navActions={navActions}>
      {children}
    </DashboardLayout>
  );
}
