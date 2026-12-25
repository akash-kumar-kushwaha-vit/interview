import { useCallback, useRef, useState } from "react";
import axios from "axios";

export function useProctoringEvents({
  active,
  sessionId,
  assignmentId,
  backendUrl,
  isAuthenticated = false,
  accessToken = "",
  initialWarningCount = 0,
}) {
  const [warningCount, setWarningCount] = useState(initialWarningCount);
  const [failedEvent, setFailedEvent] = useState(null);
  const inFlightRef = useRef(new Set());
  const authReady = Boolean(isAuthenticated || accessToken);
  const contextRef = useRef({ sessionId, assignmentId, backendUrl, accessToken, authReady });
  contextRef.current = { sessionId, assignmentId, backendUrl, accessToken, authReady };

  const persistEvent = useCallback(async ({
    eventId,
    episodeId,
    eventType,
    durationMs = 0,
    metadata = {},
    contributesWarning,
    eventStatus = "confirmed",
  }) => {
    const context = contextRef.current;
    if (!active || (!context.sessionId && !context.assignmentId) || !context.authReady) return null;
    if (inFlightRef.current.has(eventId)) return null;
    inFlightRef.current.add(eventId);

    const path = context.sessionId
      ? `/api/interview/sessions/${context.sessionId}/proctoring-events`
      : `/api/workspaces/assignments/${context.assignmentId}/proctoring-events`;
    try {
      const response = await axios.post(
        `${context.backendUrl}${path}`,
        {
          event_id: eventId,
          episode_id: episodeId,
          event_type: eventType,
          duration_ms: Math.round(durationMs),
          metadata,
          contributes_warning: contributesWarning,
          event_status: eventStatus,
        },
        {
          withCredentials: true,
          ...(context.accessToken ? { headers: { Authorization: `Bearer ${context.accessToken}` } } : {}),
        },
      );
      setWarningCount(Number(response.data.warning_count || 0));
      setFailedEvent((previous) => (previous?.eventId === eventId ? null : previous));
      return response.data;
    } catch (error) {
      if (error.response?.status !== 409) {
        setFailedEvent({ eventId, episodeId, eventType, durationMs, metadata, contributesWarning, eventStatus });
      }
      return null;
    } finally {
      inFlightRef.current.delete(eventId);
    }
  }, [active]);

  const retryFailedEvent = useCallback(async () => {
    if (!failedEvent) return;
    await persistEvent(failedEvent);
  }, [failedEvent, persistEvent]);

  return { warningCount, persistEvent, failedEvent, retryFailedEvent, setWarningCount };
}
