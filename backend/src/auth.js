import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { getDb, getSigningSecret } from "./db.js";

export const SESSION_COOKIE_NAME = "iv_session";
export const CSRF_COOKIE_NAME = "iv_csrf";
const SESSION_TTL_SECONDS = 12 * 60 * 60;
const MFA_PENDING_TTL_SECONDS = 5 * 60;
const JWT_ISSUER = "intelliview-pro";

export function httpError(status, detail) {
  const error = new Error(typeof detail === "string" ? detail : detail.message || "Request failed");
  error.status = status;
  error.detail = detail;
  return error;
}

export function safeEmail(email) {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(email || "").trim());
}

export function passwordHash(password, saltHex) {
  const salt = saltHex ? Buffer.from(saltHex, "hex") : crypto.randomBytes(16);
  const digest = crypto.pbkdf2Sync(password, salt, 310000, 32, "sha256");
  return { salt: salt.toString("hex"), hash: digest.toString("hex") };
}

export function verifyPassword(password, saltHex, hashHex) {
  if (!saltHex || !hashHex) return false;
  const candidate = passwordHash(password, saltHex);
  const expected = Buffer.from(hashHex, "hex");
  const actual = Buffer.from(candidate.hash, "hex");
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

export function createSessionToken(user, { type = "session", ttlSeconds } = {}) {
  const ttl = ttlSeconds || (type === "mfa_pending" ? MFA_PENDING_TTL_SECONDS : SESSION_TTL_SECONDS);
  return jwt.sign(
    {
      uid: user.id || "",
      role: user.role,
      sv: Number(user.session_version || 1),
      type,
    },
    getSigningSecret(),
    {
      algorithm: "HS256",
      issuer: JWT_ISSUER,
      subject: String(user.email).toLowerCase(),
      expiresIn: ttl,
    },
  );
}

export function decodeToken(token) {
  try {
    const payload = jwt.verify(String(token || ""), getSigningSecret(), {
      algorithms: ["HS256"],
      issuer: JWT_ISSUER,
    });
    return {
      email: String(payload.sub || "").toLowerCase(),
      uid: payload.uid || "",
      role: payload.role || "",
      sv: Number(payload.sv || 0),
      type: payload.type || "session",
      exp: Number(payload.exp || 0),
    };
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  for (const part of String(cookieHeader).split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

function resolveCookieOptions(resSecret = false) {
  const isProd = process.env.NODE_ENV === "production";
  const sameSiteRaw = String(process.env.COOKIE_SAMESITE || "lax").trim().toLowerCase();
  const sameSite = ["lax", "strict", "none"].includes(sameSiteRaw) ? sameSiteRaw : "lax";
  const secureEnv = String(process.env.COOKIE_SECURE || "").trim().toLowerCase();
  const secure = sameSite === "none"
    ? true
    : (secureEnv === "true" ? true : secureEnv === "false" ? false : isProd);
  return {
    httpOnly: Boolean(resSecret),
    sameSite,
    secure,
    path: "/",
  };
}

export function setAuthCookies(res, token) {
  const csrfToken = crypto.randomBytes(24).toString("base64url");
  res.cookie(SESSION_COOKIE_NAME, token, {
    ...resolveCookieOptions(true),
    maxAge: SESSION_TTL_SECONDS * 1000,
  });
  res.cookie(CSRF_COOKIE_NAME, csrfToken, {
    ...resolveCookieOptions(false),
    maxAge: SESSION_TTL_SECONDS * 1000,
  });
  return csrfToken;
}

export function clearAuthCookies(res) {
  res.clearCookie(SESSION_COOKIE_NAME, resolveCookieOptions(true));
  res.clearCookie(CSRF_COOKIE_NAME, resolveCookieOptions(false));
}

export async function getUserRecordByEmail(email, dbOverride = null) {
  if (!email) return null;
  const db = dbOverride || await getDb();
  const normalized = String(email).toLowerCase();
  const row = await db.collection("users").findOne({ email: normalized });
  if (!row) return null;

  const company = row.company_id
    ? await db.collection("companies").findOne({ id: row.company_id })
    : null;

  let preferences = {};
  try {
    preferences = JSON.parse(row.preferences_json || "{}");
  } catch {
    preferences = {};
  }

  return {
    id: row.id,
    email: row.email,
    name: row.name,
    picture: row.picture || "",
    role: row.role,
    account_status: row.account_status || "active",
    session_version: Number(row.session_version || 1),
    company_id: row.company_id || null,
    company_name: company?.name || null,
    verification_status: company?.verification_status || null,
    rejection_reason: company?.rejection_reason || "",
    suspension_reason: company?.suspension_reason || "",
    official_email: company?.official_email || "",
    company_logo: company?.logo || "",
    mfa_enabled: Boolean(row.mfa_enabled),
    preferences,
    created_at: row.created_at,
    last_login_at: row.last_login_at || null,
  };
}

export function sanitizePublicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    picture: user.picture || "",
    role: user.role,
    account_status: user.account_status,
    company_id: user.company_id,
    company_name: user.company_name,
    verification_status: user.verification_status,
    rejection_reason: user.rejection_reason || "",
    suspension_reason: user.suspension_reason || "",
    mfa_enabled: Boolean(user.mfa_enabled),
    preferences: user.preferences || {},
    created_at: user.created_at,
    last_login_at: user.last_login_at || null,
  };
}

export function authResponse(user, res = null) {
  const jwtToken = createSessionToken(user);
  if (res) setAuthCookies(res, jwtToken);
  return {
    status: "success",
    user: sanitizePublicUser(user),
  };
}

function extractRequestAuth(req) {
  const authorization = String(req.headers.authorization || "");
  if (authorization.startsWith("Bearer ")) {
    return { token: authorization.slice(7).trim(), source: "bearer" };
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return {
      token: cookies[SESSION_COOKIE_NAME],
      source: "cookie",
      csrfCookie: cookies[CSRF_COOKIE_NAME] || "",
      csrfHeader: String(req.headers["x-csrf-token"] || ""),
    };
  }
  return { token: "", source: "none" };
}

async function resolveOptionalUser(req) {
  const { token, source, csrfCookie, csrfHeader } = extractRequestAuth(req);
  if (!token) {
    req.user = null;
    return null;
  }
  if (source === "cookie" && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    if (!csrfCookie || !csrfHeader || csrfCookie !== csrfHeader) {
      throw httpError(403, "Invalid CSRF token.");
    }
  }
  const payload = decodeToken(token);
  if (!payload || payload.type !== "session") {
    throw httpError(401, "A valid sign-in is required.");
  }
  const user = await getUserRecordByEmail(payload.email);
  if (!user || user.session_version !== payload.sv || user.role !== payload.role) {
    throw httpError(401, "Your session has expired or been revoked. Please sign in again.");
  }
  req.user = sanitizePublicUser(user);
  return req.user;
}

export async function optionalUser(req, res, next) {
  await resolveOptionalUser(req);
  next();
}

async function resolveAuthenticatedUser(req) {
  await resolveOptionalUser(req);
  if (!req.user) throw httpError(401, "A valid sign-in is required.");
  if (req.user.account_status === "suspended") {
    throw httpError(403, "This account has been suspended by an administrator.");
  }
  if (req.user.account_status === "archived") {
    throw httpError(403, "This account has been archived and is no longer active.");
  }
  if (req.user.role === "company" && req.user.verification_status === "SUSPENDED") {
    throw httpError(403, req.user.suspension_reason
      ? `Company account suspended: ${req.user.suspension_reason}`
      : "Your company account has been suspended.");
  }
  if (req.user.role === "company" && req.user.verification_status === "ARCHIVED") {
    throw httpError(403, "Your company account has been archived.");
  }
  return req.user;
}

export async function authenticateUser(req, res, next) {
  await resolveAuthenticatedUser(req);
  next();
}

export const requireUser = authenticateUser;
export const requireActiveAccount = authenticateUser;

export function authorizeRoles(...allowedRoles) {
  const allowed = new Set(allowedRoles);
  return async (req, res, next) => {
    await resolveAuthenticatedUser(req);
    if (!allowed.has(req.user.role)) {
      const label = allowed.has("admin")
        ? "Administrator"
        : allowed.has("company")
          ? "Company"
          : "Candidate";
      throw httpError(403, `${label} portal authorization is required.`);
    }
    if (req.user.role === "company" && !req.user.company_id) {
      throw httpError(403, "Company profile association is missing.");
    }
    next();
  };
}

export const requireCandidate = authorizeRoles("candidate");
export const requireCompany = authorizeRoles("company");
export const requireAdmin = authorizeRoles("admin");

export async function requireApprovedCompany(req, res, next) {
  await resolveAuthenticatedUser(req);
  if (req.user.role !== "company") {
    throw httpError(403, "Company portal authorization is required.");
  }
  if (!req.user.company_id) {
    throw httpError(403, "Company profile association is missing.");
  }
  if (req.user.verification_status === "PENDING") {
    throw httpError(403, "Company verification is pending admin approval.");
  }
  if (req.user.verification_status === "REJECTED") {
    throw httpError(403, req.user.rejection_reason
      ? `Company verification was rejected: ${req.user.rejection_reason}`
      : "Company verification was rejected. Update details and resubmit.");
  }
  if (req.user.verification_status !== "APPROVED") {
    throw httpError(403, "Approved company status is required for this action.");
  }
  next();
}

export function verifyResourceOwnership(ownerEmail, actor, message = "You do not have permission to access this resource.") {
  if (!actor || String(ownerEmail || "").toLowerCase() !== String(actor.email || "").toLowerCase()) {
    throw httpError(403, message);
  }
}

export function createRateLimiter({ windowMs = 15 * 60 * 1000, max = 30, keyPrefix = "auth" } = {}) {
  const buckets = new Map();
  return (req, res, next) => {
    if (process.env.DISABLE_AUTH_RATE_LIMIT === "1") return next();
    const now = Date.now();
    const ip = req.ip || req.socket?.remoteAddress || "unknown";
    const key = `${keyPrefix}:${ip}`;
    let entry = buckets.get(key);
    if (!entry || now - entry.windowStart > windowMs) {
      entry = { windowStart: now, count: 0 };
      buckets.set(key, entry);
    }
    entry.count += 1;
    if (buckets.size > 5000) {
      for (const [k, v] of buckets) {
        if (now - v.windowStart > windowMs) buckets.delete(k);
      }
    }
    if (entry.count > max) {
      throw httpError(429, "Too many authentication attempts. Please wait a few minutes and try again.");
    }
    next();
  };
}

// RFC 4648 Base32 + RFC 6238 TOTP for Admin MFA
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function generateTotpSecret(bytes = 20) {
  const buf = crypto.randomBytes(bytes);
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(input) {
  const cleaned = String(input || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpCode(secret, timeStepOffset = 0, timestampMs = Date.now()) {
  const key = decodeBase32(secret);
  const counter = Math.floor(timestampMs / 1000 / 30) + timeStepOffset;
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac("sha1", key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code = ((hmac[offset] & 0x7f) << 24)
    | ((hmac[offset + 1] & 0xff) << 16)
    | ((hmac[offset + 2] & 0xff) << 8)
    | (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, "0");
}

export function verifyTotpToken(secret, token) {
  const normalized = String(token || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(normalized) || !secret) return false;
  for (const offset of [-1, 0, 1]) {
    if (generateTotpCode(secret, offset) === normalized) return true;
  }
  return false;
}

export function buildOtpAuthUri(email, secret, issuer = "IntelliView Pro") {
  const label = encodeURIComponent(`${issuer}:${email}`);
  return `otpauth://totp/${label}?secret=${encodeURIComponent(secret)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

export async function createNotification(db, { userEmail, title, message, type = "info" }) {
  if (!userEmail) return;
  const now = Math.floor(Date.now() / 1000);
  await db.collection("notifications").insertOne({
    id: crypto.randomUUID(),
    user_email: String(userEmail).toLowerCase(),
    title: String(title).slice(0, 160),
    message: String(message).slice(0, 1000),
    type,
    is_read: 0,
    created_at: now,
  });
}

export async function notifyAllAdmins(db, { title, message, type = "info" }) {
  const admins = await db.collection("users").find(
    { role: "admin", account_status: "active" },
    { projection: { email: 1 } },
  ).toArray();
  for (const admin of admins) {
    await createNotification(db, { userEmail: admin.email, title, message, type });
  }
}

export async function recordAuditLog(db, {
  admin,
  action,
  targetType,
  targetId,
  previousStatus = "",
  newStatus = "",
  reason = "",
  metadata = {},
}) {
  const now = Math.floor(Date.now() / 1000);
  await db.collection("admin_audit_logs").insertOne({
    id: crypto.randomUUID(),
    admin_id: admin.id || admin.email,
    admin_email: admin.email,
    action,
    target_type: targetType,
    target_id: String(targetId),
    previous_status: String(previousStatus || ""),
    new_status: String(newStatus || ""),
    reason: String(reason || "").slice(0, 1000),
    metadata_json: JSON.stringify(metadata || {}),
    created_at: now,
  });
}
