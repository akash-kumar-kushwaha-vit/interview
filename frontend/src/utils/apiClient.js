import axios from "axios";

export function readCookie(name) {
  if (typeof document === "undefined" || !document.cookie) return "";
  const prefix = `${name}=`;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      try {
        return decodeURIComponent(trimmed.slice(prefix.length));
      } catch {
        return trimmed.slice(prefix.length);
      }
    }
  }
  return "";
}

export function buildApiHeaders(extra = {}) {
  const csrf = readCookie("iv_csrf");
  return {
    ...extra,
    ...(csrf ? { "X-CSRF-Token": csrf } : {}),
  };
}

axios.defaults.withCredentials = true;

axios.interceptors.request.use((config) => {
  config.withCredentials = true;
  const method = String(config.method || "get").toLowerCase();
  if (!["get", "head", "options"].includes(method)) {
    const csrf = readCookie("iv_csrf");
    if (csrf) {
      config.headers = config.headers || {};
      if (!config.headers["X-CSRF-Token"]) {
        config.headers["X-CSRF-Token"] = csrf;
      }
    }
  }
  return config;
});

export default axios;
