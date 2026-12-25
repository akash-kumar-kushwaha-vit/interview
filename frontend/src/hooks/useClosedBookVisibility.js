import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { createClosedBookTracker } from "../utils/closedBookVisibility";

export function useClosedBookVisibility({
  active,
  sessionId,
  backendUrl,
  isAuthenticated = false,
  accessToken = "",
  initialWarningCount = 0,
}) {
  const [warningCount, setWarningCount] = useState(initialWarningCount);
  const [bannerVisible, setBannerVisible] = useState(false);
  const [failedWarning, setFailedWarning] = useState(null);
  const [retrying, setRetrying] = useState(false);

  const authReady = Boolean(isAuthenticated || accessToken);
  const sessionRef = useRef({ sessionId, backendUrl, accessToken, authReady });
  sessionRef.current = { sessionId, backendUrl, accessToken, authReady };

  const pendingRevealRef = useRef(false);
  const inFlightEventsRef = useRef(new Set());

  useEffect(() => {
    setWarningCount(Number(initialWarningCount || 0));
  }, [initialWarningCount, sessionId]);

  const persistWarning = useCallback(async ({ eventId, hiddenDurationMs, showImmediately }) => {
    const current = sessionRef.current;
    if (!current.sessionId || !current.authReady) return;
    if (inFlightEventsRef.current.has(eventId)) return;
    inFlightEventsRef.current.add(eventId);

    try {
      const response = await axios.post(
        `${current.backendUrl}/api/interview/sessions/${current.sessionId}/tab-warnings`,
        {
          event_id: eventId,
          hidden_duration_ms: Math.round(hiddenDurationMs),
        },
        {
          withCredentials: true,
          ...(current.accessToken ? { headers: { Authorization: `Bearer ${current.accessToken}` } } : {}),
        },
      );
      setWarningCount(Number(response.data.warning_count || 0));
      setFailedWarning((prev) => (prev?.eventId === eventId ? null : prev));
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
    if (!active || !sessionId || !authReady) {
      pendingRevealRef.current = false;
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

    tracker.setActive(true, document.visibilityState);

    const onVisibilityChange = () => {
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
  }, [active, sessionId, authReady]);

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
    setBannerVisible(false);
  }, []);

  return {
    warningCount,
    bannerVisible,
    failedWarning,
    retrying,
    retryFailedWarning,
    dismissBanner,
  };
}
