import assert from "node:assert/strict";
import test from "node:test";
import { getHomeRouteForUser, normalizePortalRole, resolveRouteAccess } from "../src/utils/portalRouting.js";

test("role normalization maps candidate, company, and admin strictly", () => {
  assert.equal(normalizePortalRole("candidate"), "candidate");
  assert.equal(normalizePortalRole("company"), "company");
  assert.equal(normalizePortalRole("recruiter"), "company");
  assert.equal(normalizePortalRole("admin"), "admin");
  assert.equal(normalizePortalRole("superuser"), null);
});

test("home routes isolate candidate, pending/approved company, and admin portals", () => {
  assert.equal(getHomeRouteForUser({ role: "candidate" }), "/candidate/dashboard");
  assert.equal(getHomeRouteForUser({ role: "company", verification_status: "PENDING" }), "/company/verification");
  assert.equal(getHomeRouteForUser({ role: "company", verification_status: "REJECTED" }), "/company/verification");
  assert.equal(getHomeRouteForUser({ role: "company", verification_status: "APPROVED" }), "/company/dashboard");
  assert.equal(getHomeRouteForUser({ role: "admin" }), "/admin/dashboard");
});

test("protected route access rejects unauthenticated and cross-role access", () => {
  assert.deepEqual(
    resolveRouteAccess({ user: null, requiredRole: "candidate" }),
    { allowed: false, redirectTo: "/candidate/login" },
  );
  assert.deepEqual(
    resolveRouteAccess({ user: null, requiredRole: "company", requireApproved: true }),
    { allowed: false, redirectTo: "/company/login" },
  );
  assert.deepEqual(
    resolveRouteAccess({ user: null, requiredRole: "admin" }),
    { allowed: false, redirectTo: "/admin/login" },
  );

  const candUser = { role: "candidate", email: "cand@example.com" };
  assert.deepEqual(
    resolveRouteAccess({ user: candUser, requiredRole: "company", requireApproved: true }),
    { allowed: false, redirectTo: "/candidate/dashboard" },
  );
  assert.deepEqual(
    resolveRouteAccess({ user: candUser, requiredRole: "admin" }),
    { allowed: false, redirectTo: "/candidate/dashboard" },
  );

  const pendingComp = { role: "company", verification_status: "PENDING", email: "comp@example.com" };
  assert.deepEqual(
    resolveRouteAccess({ user: pendingComp, requiredRole: "company", requireApproved: false }),
    { allowed: true, redirectTo: null },
  );
  assert.deepEqual(
    resolveRouteAccess({ user: pendingComp, requiredRole: "company", requireApproved: true }),
    { allowed: false, redirectTo: "/company/verification" },
  );
  assert.deepEqual(
    resolveRouteAccess({ user: pendingComp, requiredRole: "candidate" }),
    { allowed: false, redirectTo: "/company/verification" },
  );

  const approvedComp = { role: "company", verification_status: "APPROVED", email: "comp2@example.com" };
  assert.deepEqual(
    resolveRouteAccess({ user: approvedComp, requiredRole: "company", requireApproved: true }),
    { allowed: true, redirectTo: null },
  );

  const adminUser = { role: "admin", email: "admin@example.com" };
  assert.deepEqual(
    resolveRouteAccess({ user: adminUser, requiredRole: "company", requireApproved: true }),
    { allowed: false, redirectTo: "/admin/dashboard" },
  );
  assert.deepEqual(
    resolveRouteAccess({ user: adminUser, requiredRole: "candidate" }),
    { allowed: false, redirectTo: "/admin/dashboard" },
  );
  assert.deepEqual(
    resolveRouteAccess({ user: adminUser, requiredRole: "admin" }),
    { allowed: true, redirectTo: null },
  );
});
