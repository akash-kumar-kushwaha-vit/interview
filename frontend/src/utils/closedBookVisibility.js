export const CLOSED_BOOK_HIDDEN_THRESHOLD_MS = 10000;

function defaultEventId() {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `tab_${globalThis.crypto.randomUUID()}`;
  }
  return `tab_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function createClosedBookTracker({
  thresholdMs = CLOSED_BOOK_HIDDEN_THRESHOLD_MS,
  now = () => Date.now(),
  schedule = (fn, ms) => setTimeout(fn, ms),
  cancelSchedule = (id) => clearTimeout(id),
  createEventId = defaultEventId,
  onEpisodeExceeded,
  onReturnAfterTrigger,
}) {
  let active = false;
  let episode = null;

  const clearEpisode = () => {
    if (episode?.timerId != null) {
      cancelSchedule(episode.timerId);
    }
    episode = null;
  };

  const scheduleCheck = (currentEpisode, delayMs) => {
    currentEpisode.timerId = schedule(() => {
      if (!active || episode !== currentEpisode || currentEpisode.triggered) return;
      const elapsed = now() - currentEpisode.hiddenAt;
      if (elapsed > thresholdMs) {
        currentEpisode.triggered = true;
        currentEpisode.pendingReveal = true;
        onEpisodeExceeded?.({
          eventId: currentEpisode.eventId,
          hiddenDurationMs: elapsed,
          returnedToPage: false,
        });
      } else {
        scheduleCheck(currentEpisode, Math.max(25, thresholdMs - elapsed + 50));
      }
    }, delayMs);
  };

  const handleVisibilityChange = (visibilityState) => {
    if (!active) {
      clearEpisode();
      return;
    }

    if (visibilityState === "hidden") {
      if (episode) return;
      const currentEpisode = {
        eventId: createEventId(),
        hiddenAt: now(),
        triggered: false,
        pendingReveal: false,
        timerId: null,
      };
      episode = currentEpisode;
      scheduleCheck(currentEpisode, thresholdMs + 50);
      return;
    }

    if (!episode) return;
    const currentEpisode = episode;
    if (currentEpisode.timerId != null) {
      cancelSchedule(currentEpisode.timerId);
      currentEpisode.timerId = null;
    }

    const elapsed = now() - currentEpisode.hiddenAt;
    if (!currentEpisode.triggered && elapsed > thresholdMs) {
      currentEpisode.triggered = true;
      onEpisodeExceeded?.({
        eventId: currentEpisode.eventId,
        hiddenDurationMs: elapsed,
        returnedToPage: true,
      });
    } else if (currentEpisode.triggered && currentEpisode.pendingReveal) {
      currentEpisode.pendingReveal = false;
      onReturnAfterTrigger?.({ eventId: currentEpisode.eventId });
    }

    episode = null;
  };

  const setActive = (nextActive, currentVisibilityState = "visible") => {
    const normalized = Boolean(nextActive);
    if (normalized === active) return;
    active = normalized;
    if (!active) {
      clearEpisode();
      return;
    }
    if (currentVisibilityState === "hidden") {
      handleVisibilityChange("hidden");
    }
  };

  return {
    setActive,
    handleVisibilityChange,
    dispose: () => {
      active = false;
      clearEpisode();
    },
    isEpisodeActive: () => Boolean(episode),
  };
}
