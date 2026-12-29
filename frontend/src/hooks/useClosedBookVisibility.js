import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { createClosedBookTracker } from "../utils/closedBookVisibility";

export function useClosedBookVisibility({
  active,
  sessionId = null,
  assignmentId = null,
  backendUrl,
  isAuthenticated = false,
  accessToken = "",
  initialWarningCount = 0,
  onWarningCountChange = null,
  onTerminated = null,
}) {
  const [warningCount, setWarningCount] = useState(initialWarningCount);
  const [bannerVisible, setBannerVisible] = useState(false);
  const [failedWarning, setFailedWarning] = useState(null);
  const [retrying, setRetrying] = useState(false);
  const [tabHidden, setTabHidden] = useState(false);

  const authReady = Boolean(isAuthenticated || accessToken);
  const sessionRef = useRef({ sessionId, assignmentId, backendUrl, accessToken, authReady });
  sessionRef.current = { sessionId, assignmentId, backendUrl, accessToken, authReady };

  const callbacksRef = useRef({ onWarningCountChange, onTerminated });
  callbacksRef.current = { onWarningCountChange, onTerminated };

  const pendingRevealRef = useRef(false);
  const inFlightEventsRef = useRef(new Set());

  useEffect(() => {
    setWarningCount(Number(initialWarningCount || 0));
  }, [initialWarningCount, sessionId, assignmentId]);

  const persistWarning = useCallback(async ({ eventId, hiddenDurationMs, showImmediately }) => {
    const current = sessionRef.current;
    if ((!current.sessionId && !current.assignmentId) || !current.authReady) return;
    if (inFlightEventsRef.current.has(eventId)) return;
    inFlightEventsRef.current.add(eventId);

    const url = current.sessionId
      ? `${current.backendUrl}/api/interview/sessions/${current.sessionId}/tab-warnings`
      : `${current.backendUrl}/api/workspaces/assignments/${current.assignmentId}/proctoring-events`;
    const body = current.sessionId
      ? {
          event_id: eventId,
          hidden_duration_ms: Math.round(hiddenDurationMs),
        }
      : {
          event_id: eventId,
          episode_id: eventId,
          event_type: "TAB_SWITCH",
          duration_ms: Math.round(hiddenDurationMs),
          contributes_warning: true,
          event_status: "confirmed",
          metadata: { source: "page_visibility_api" },
        };

    try {
      const response = await axios.post(url, body, {
        withCredentials: true,
        ...(current.accessToken ? { headers: { Authorization: `Bearer ${current.accessToken}` } } : {}),
      });
      const nextCount = Number(response.data.warning_count || 0);
      setWarningCount(nextCount);
      callbacksRef.current.onWarningCountChange?.(nextCount, response.data);
      setFailedWarning((prev) => (prev?.eventId === eventId ? null : prev));

      if (response.data.cancelled) {
        pendingRevealRef.current = false;
        setBannerVisible(false);
        callbacksRef.current.onTerminated?.(
          response.data.cancellation_reason || "Assessment terminated: reached maximum warning limit.",
          response.data,
        );
        return;
      }

      if (showImmediately || document.visibilityState === "visible") {
        pendingRevealRef.current = false;
        setBannerVisible(true);
      } else {
        pendingRevealRef.current = true;
      }
    } catch (error) {
      const status = error.response?.status;
      if (status === 409) {
        return;
      }
      setFailedWarning({
        eventId,
        hiddenDurationMs,
        message: status === 401
          ? "Your sign-in expired before this warning could be saved."
          : "Could not save the tab-inactivity warning to the server.",
      });
      if (showImmediately || document.visibilityState === "visible") {
        pendingRevealRef.current = false;
        setBannerVisible(true);
      } else {
        pendingRevealRef.current = true;
      }
    } finally {
      inFlightEventsRef.current.delete(eventId);
    }
  }, []);

  const persistRef = useRef(persistWarning);
  persistRef.current = persistWarning;

  useEffect(() => {
    const hasTarget = Boolean(sessionId || assignmentId);
    if (!active || !hasTarget || !authReady) {
      pendingRevealRef.current = false;
      setTabHidden(false);
      return undefined;
    }

    const tracker = createClosedBookTracker({
      onEpisodeExceeded: ({ eventId, hiddenDurationMs, returnedToPage }) => {
        if (!returnedToPage) {
          pendingRevealRef.current = true;
        }
        persistRef.current({
          eventId,
          hiddenDurationMs,
          showImmediately: returnedToPage,
        });
      },
      onReturnAfterTrigger: () => {
        if (pendingRevealRef.current) {
          pendingRevealRef.current = false;
          setBannerVisible(true);
        }
      },
    });

    setTabHidden(document.visibilityState === "hidden");
    tracker.setActive(true, document.visibilityState);

    const onVisibilityChange = () => {
      setTabHidden(document.visibilityState === "hidden");
      tracker.handleVisibilityChange(document.visibilityState);
      if (document.visibilityState === "visible" && pendingRevealRef.current) {
        pendingRevealRef.current = false;
        setBannerVisible(true);
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      tracker.dispose();
    };
  }, [active, sessionId, assignmentId, authReady]);

  // Automatically flush any queued warning once network reconnects
  useEffect(() => {
    if (!active || !failedWarning) return undefined;
    const onOnline = () => {
      persistRef.current({
        eventId: failedWarning.eventId,
        hiddenDurationMs: failedWarning.hiddenDurationMs,
        showImmediately: document.visibilityState === "visible",
      });
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [active, failedWarning]);

  const retryFailedWarning = useCallback(async () => {
    if (!failedWarning || retrying) return;
    setRetrying(true);
    try {
      await persistRef.current({
        eventId: failedWarning.eventId,
        hiddenDurationMs: failedWarning.hiddenDurationMs,
        showImmediately: true,
      });
    } finally {
      setRetrying(false);
    }
  }, [failedWarning, retrying]);

  const dismissBanner = useCallback(() => {
    pendingRevealRef.current = false;
    setBannerVisible(false);
  }, []);

  return {
    warningCount,
    bannerVisible,
    tabHidden,
    failedWarning,
    retrying,
    retryFailedWarning,
    dismissBanner,
  };
}
