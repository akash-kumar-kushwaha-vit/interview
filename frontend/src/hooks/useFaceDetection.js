import { useCallback, useEffect, useRef, useState } from "react";
import { createEpisodeId, proctoringConfig } from "../utils/proctoringConfig";

const MEDIAPIPE_WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm";
const BLAZEFACE_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite";

export function useFaceDetection({
  active,
  persistEvent,
  onWarning,
  onFaceRestored = null,
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const detectorRef = useRef(null);
  const intervalRef = useRef(null);
  const lastVideoTsRef = useRef(0);
  const absentSinceRef = useRef(null);
  const missingEpisodeRef = useRef(null);
  const missingWarnedRef = useRef(false);
  const missingStableStartRef = useRef(null);
  const multipleSinceRef = useRef(null);
  const multipleEpisodeRef = useRef(null);
  const multipleWarnedRef = useRef(false);
  const cameraUnavailableRecordedRef = useRef(false);

  const [retryCount, setRetryCount] = useState(0);
  const [status, setStatus] = useState("initializing");
  const [message, setMessage] = useState("Initializing camera detection…");
  const [remainingMs, setRemainingMs] = useState(proctoringConfig.faceMissingThresholdMs);

  const persistRef = useRef(persistEvent);
  const onWarningRef = useRef(onWarning);
  const onRestoredRef = useRef(onFaceRestored);
  persistRef.current = persistEvent;
  onWarningRef.current = onWarning;
  onRestoredRef.current = onFaceRestored;

  const stopCameraResources = useCallback(() => {
    if (intervalRef.current) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (detectorRef.current?.close) {
      try {
        detectorRef.current.close();
      } catch {
        // Ignore close errors
      }
    }
    detectorRef.current = null;
  }, []);

  const retryCamera = useCallback(() => {
    cameraUnavailableRecordedRef.current = false;
    absentSinceRef.current = null;
    missingEpisodeRef.current = null;
    missingWarnedRef.current = false;
    missingStableStartRef.current = null;
    multipleSinceRef.current = null;
    multipleEpisodeRef.current = null;
    multipleWarnedRef.current = false;
    setRetryCount((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!active) {
      stopCameraResources();
      absentSinceRef.current = null;
      missingEpisodeRef.current = null;
      missingWarnedRef.current = false;
      missingStableStartRef.current = null;
      multipleSinceRef.current = null;
      multipleEpisodeRef.current = null;
      multipleWarnedRef.current = false;
      cameraUnavailableRecordedRef.current = false;
      setStatus("inactive");
      setMessage("Camera detection is inactive.");
      setRemainingMs(proctoringConfig.faceMissingThresholdMs);
      return undefined;
    }

    let disposed = false;
    let permissionStatus = null;
    let activeTrack = null;

    const recordCameraDisconnect = (reasonKey, uiMessage) => {
      if (disposed) return;
      stopCameraResources();
      setStatus("camera_unavailable");
      setMessage(uiMessage);
      if (!cameraUnavailableRecordedRef.current) {
        cameraUnavailableRecordedRef.current = true;
        persistRef.current?.({
          eventId: createEpisodeId("camera"),
          episodeId: createEpisodeId("camera_episode"),
          eventType: "CAMERA_UNAVAILABLE",
          durationMs: 0,
          metadata: { reason: reasonKey },
          contributesWarning: false,
          eventStatus: "technical",
        });
      }
    };

    const handleTrackEnded = () => {
      recordCameraDisconnect("track_ended", "Camera disconnected. Reconnect your camera and restore access.");
    };

    const handleTrackMute = () => {
      if (activeTrack?.readyState === "ended") {
        handleTrackEnded();
      } else if (!disposed) {
        setStatus("camera_unavailable");
        setMessage("Camera feed interrupted. Check your camera connection.");
      }
    };

    const handleTrackUnmute = () => {
      if (!disposed && activeTrack?.readyState === "live" && detectorRef.current) {
        setStatus("detected");
        setMessage("Camera feed restored");
      }
    };

    const handleDeviceChange = async () => {
      if (disposed || !streamRef.current) return;
      const track = streamRef.current.getVideoTracks()[0];
      if (!track || track.readyState !== "live") {
        handleTrackEnded();
        return;
      }
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const hasVideoInput = devices.some((d) => d.kind === "videoinput");
        if (!hasVideoInput) {
          recordCameraDisconnect("device_removed", "Camera device removed. Reconnect a webcam to continue monitoring.");
        }
      } catch {
        // Ignore device enumeration errors
      }
    };

    const handlePermissionChange = () => {
      if (permissionStatus?.state === "denied") {
        recordCameraDisconnect("permission_revoked", "Camera permission revoked. Re-enable camera access in browser settings.");
      }
    };

    const createFaceDetector = async () => {
      const vision = await import("@mediapipe/tasks-vision");
      const filesetResolver = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
      try {
        return await vision.FaceDetector.createFromOptions(filesetResolver, {
          baseOptions: { modelAssetPath: BLAZEFACE_MODEL_URL, delegate: "GPU" },
          runningMode: "VIDEO",
          minDetectionConfidence: proctoringConfig.minimumFaceConfidence,
        });
      } catch {
        return vision.FaceDetector.createFromOptions(filesetResolver, {
          baseOptions: { modelAssetPath: BLAZEFACE_MODEL_URL, delegate: "CPU" },
          runningMode: "VIDEO",
          minDetectionConfidence: proctoringConfig.minimumFaceConfidence,
        });
      }
    };

    const initialize = async () => {
      setStatus("initializing");
      setMessage("Requesting camera access…");
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw Object.assign(new Error("Camera API unavailable"), { name: "NotSupportedError" });
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
        if (disposed) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        activeTrack = stream.getVideoTracks()[0] || null;
        if (!activeTrack || activeTrack.readyState !== "live") {
          throw Object.assign(new Error("Camera video track is not live."), { name: "NotReadableError" });
        }

        activeTrack.addEventListener("ended", handleTrackEnded);
        activeTrack.addEventListener("mute", handleTrackMute);
        activeTrack.addEventListener("unmute", handleTrackUnmute);
        navigator.mediaDevices.addEventListener?.("devicechange", handleDeviceChange);

        if (navigator.permissions?.query) {
          navigator.permissions.query({ name: "camera" })
            .then((perm) => {
              if (disposed) return;
              permissionStatus = perm;
              if (perm.state === "denied") {
                handlePermissionChange();
                return;
              }
              perm.addEventListener("change", handlePermissionChange);
            })
            .catch(() => {});
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        setMessage("Loading local face detection…");
        try {
          const detector = await createFaceDetector();
          if (disposed) {
            detector.close?.();
            return;
          }
          detectorRef.current = detector;
          setStatus("detected");
          setMessage("Camera active");
        } catch {
          if (!disposed) {
            // Stop idle stream if detector could not initialize, leaving clear status + retry
            setStatus("detection_unavailable");
            setMessage("Face detection unavailable; camera stays private.");
            persistRef.current?.({
              eventId: createEpisodeId("detection"),
              episodeId: createEpisodeId("detection_episode"),
              eventType: "DETECTION_UNAVAILABLE",
              durationMs: 0,
              metadata: { reason: "model_initialization_failed" },
              contributesWarning: false,
              eventStatus: "technical",
            });
          }
          return;
        }

        const runDetection = () => {
          if (disposed || !detectorRef.current || !videoRef.current) return;
          const track = streamRef.current?.getVideoTracks()?.[0];
          if (!track || track.readyState !== "live") {
            handleTrackEnded();
            return;
          }
          const video = videoRef.current;
          if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) return;

          try {
            const rawTs = Math.round(performance.now());
            const videoTs = rawTs > lastVideoTsRef.current ? rawTs : lastVideoTsRef.current + 1;
            lastVideoTsRef.current = videoTs;
            const now = performance.now();

            const result = detectorRef.current.detectForVideo(video, videoTs);
            const confidentFaces = (result.detections || []).filter((detection) =>
              Number(detection.categories?.[0]?.score || 0) >= proctoringConfig.minimumFaceConfidence,
            );

            if (confidentFaces.length === 1) {
              if (!missingStableStartRef.current) missingStableStartRef.current = now;
              if (now - missingStableStartRef.current >= proctoringConfig.faceRecoveryThresholdMs) {
                if (absentSinceRef.current || missingWarnedRef.current) {
                  absentSinceRef.current = null;
                  missingEpisodeRef.current = null;
                  missingWarnedRef.current = false;
                  onRestoredRef.current?.();
                }
                if (multipleSinceRef.current || multipleEpisodeRef.current) {
                  multipleSinceRef.current = null;
                  multipleEpisodeRef.current = null;
                  multipleWarnedRef.current = false;
                }
              }
              setStatus("detected");
              setMessage("Face detected");
              setRemainingMs(proctoringConfig.faceMissingThresholdMs);
            } else if (confidentFaces.length === 0) {
              missingStableStartRef.current = null;
              if (!absentSinceRef.current) {
                absentSinceRef.current = now;
                missingEpisodeRef.current = createEpisodeId("face_missing");
                missingWarnedRef.current = false;
              }
              if (multipleSinceRef.current) {
                multipleSinceRef.current = null;
                multipleEpisodeRef.current = null;
                multipleWarnedRef.current = false;
              }

              const elapsed = now - absentSinceRef.current;
              const remaining = Math.max(0, proctoringConfig.faceMissingThresholdMs - elapsed);
              setRemainingMs(remaining);

              if (elapsed < 10_000) {
                setStatus("detected");
                setMessage("Face detected");
              } else if (elapsed < 35_000) {
                setStatus("return");
                setMessage("No face detected — please return to the camera frame.");
              } else {
                setStatus("warning");
                setMessage(remaining > 0 ? `No face detected (${Math.ceil(remaining / 1000)}s)` : "Face missing warning");
              }

              if (elapsed >= proctoringConfig.faceMissingThresholdMs && !missingWarnedRef.current) {
                missingWarnedRef.current = true;
                const warning = {
                  eventId: createEpisodeId("face_missing_event"),
                  episodeId: missingEpisodeRef.current,
                  eventType: "FACE_MISSING",
                  durationMs: Math.round(elapsed),
                  metadata: { detection_confidence_threshold: proctoringConfig.minimumFaceConfidence },
                  contributesWarning: true,
                  eventStatus: "confirmed",
                };
                persistRef.current?.(warning);
                onWarningRef.current?.("No face detected continuously for 60 seconds. Please stay visible in your camera.", warning);
              }
            } else {
              missingStableStartRef.current = null;
              if (!multipleSinceRef.current) {
                multipleSinceRef.current = now;
                multipleEpisodeRef.current = createEpisodeId("multiple_faces");
                multipleWarnedRef.current = false;
              }
              const elapsed = now - multipleSinceRef.current;
              if (elapsed >= proctoringConfig.multipleFaceThresholdMs && !multipleWarnedRef.current) {
                multipleWarnedRef.current = true;
                const warning = {
                  eventId: createEpisodeId("multiple_faces_event"),
                  episodeId: multipleEpisodeRef.current,
                  eventType: "MULTIPLE_FACES",
                  durationMs: Math.round(elapsed),
                  metadata: { face_count: confidentFaces.length },
                  contributesWarning: true,
                  eventStatus: "confirmed",
                };
                persistRef.current?.(warning);
                onWarningRef.current?.(
                  `Multiple faces detected (${confidentFaces.length} visible). Only the candidate should be in view.`,
                  warning,
                );
              }
              setStatus("multiple");
              setMessage(`Multiple faces detected (${confidentFaces.length})`);
            }
          } catch {
            setStatus("detection_unavailable");
            setMessage("Face detection temporarily interrupted.");
          }
        };

        intervalRef.current = window.setInterval(runDetection, proctoringConfig.detectionIntervalMs);
      } catch (error) {
        const messageText = error?.name === "NotAllowedError" || error?.name === "PermissionDeniedError"
          ? "Camera permission denied. Allow camera access and click Restore Camera."
          : "Camera unavailable or disconnected. Reconnect your camera and retry.";
        recordCameraDisconnect(error?.name || "camera_unavailable", messageText);
      }
    };

    initialize();
    return () => {
      disposed = true;
      if (activeTrack) {
        activeTrack.removeEventListener("ended", handleTrackEnded);
        activeTrack.removeEventListener("mute", handleTrackMute);
        activeTrack.removeEventListener("unmute", handleTrackUnmute);
      }
      navigator.mediaDevices?.removeEventListener?.("devicechange", handleDeviceChange);
      if (permissionStatus) {
        permissionStatus.removeEventListener("change", handlePermissionChange);
      }
      stopCameraResources();
    };
  }, [active, retryCount, stopCameraResources]);

  return {
    videoRef,
    status,
    message,
    remainingMs,
    retryCamera,
  };
}
