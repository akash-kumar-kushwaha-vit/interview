import { useEffect, useRef, useState } from "react";
import { createEpisodeId, proctoringConfig } from "../utils/proctoringConfig";

export function useFaceDetection({ active, persistEvent, onWarning }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const detectorRef = useRef(null);
  const intervalRef = useRef(null);
  const absentSinceRef = useRef(null);
  const missingEpisodeRef = useRef(null);
  const missingWarnedRef = useRef(false);
  const missingStableStartRef = useRef(null);
  const multipleSinceRef = useRef(null);
  const multipleEpisodeRef = useRef(null);
  const multipleWarnedRef = useRef(false);
  const [status, setStatus] = useState("initializing");
  const [message, setMessage] = useState("Initializing camera detection…");
  const [remainingMs, setRemainingMs] = useState(proctoringConfig.faceMissingThresholdMs);
  const [warningCountDisplay, setWarningCountDisplay] = useState(0);
  const persistRef = useRef(persistEvent);
  const onWarningRef = useRef(onWarning);
  persistRef.current = persistEvent;
  onWarningRef.current = onWarning;

  useEffect(() => {
    const previewVideo = videoRef.current;
    if (!active) {
      if (intervalRef.current) window.clearInterval(intervalRef.current);
      intervalRef.current = null;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      if (previewVideo) previewVideo.srcObject = null;
      detectorRef.current = null;
      setStatus("inactive");
      setMessage("Camera detection is inactive.");
      return undefined;
    }

    let disposed = false;
    const initialize = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera API unavailable");
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
        if (disposed) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setStatus("initializing");
        setMessage("Loading face detection…");

        try {
          const vision = await import("@mediapipe/tasks-vision");
          const filesetResolver = await vision.FilesetResolver.forVisionTasks(
            "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm",
          );
          const detector = await vision.FaceDetector.createFromOptions(filesetResolver, {
            baseOptions: {
              modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite",
              delegate: "GPU",
            },
            runningMode: "VIDEO",
            minDetectionConfidence: proctoringConfig.minimumFaceConfidence,
          });
          if (disposed) return;
          detectorRef.current = detector;
          setStatus("detected");
          setMessage("Camera ready");
        } catch {
          if (!disposed) {
            setStatus("detection_unavailable");
            setMessage("Face detection unavailable; camera remains private.");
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

        const runDetection = async () => {
          if (disposed || !detectorRef.current || !videoRef.current) return;
          const video = videoRef.current;
          if (video.readyState < 2) return;

          try {
            const now = performance.now();
            const result = detectorRef.current.detectForVideo(video, now);
            const confidentFaces = (result.detections || []).filter((detection) =>
              Number(detection.categories?.[0]?.score || 0) >= proctoringConfig.minimumFaceConfidence,
            );

            if (confidentFaces.length === 1) {
              if (!missingStableStartRef.current) missingStableStartRef.current = now;
              if (now - missingStableStartRef.current >= proctoringConfig.faceRecoveryThresholdMs) {
                if (absentSinceRef.current) {
                  absentSinceRef.current = null;
                  missingEpisodeRef.current = null;
                  missingWarnedRef.current = false;
                }
                if (multipleSinceRef.current) multipleSinceRef.current = null;
                if (multipleEpisodeRef.current) {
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
              if (elapsed < 10_000) {
                setStatus("detected");
                setMessage("Face detected"); // short smoothing period: avoid false status changes
              } else if (elapsed < 30_000) {
                setStatus("return");
                setMessage("Please return to the camera frame.");
                setRemainingMs(Math.max(0, proctoringConfig.faceMissingThresholdMs - elapsed));
              } else {
                setStatus("warning");
                const remaining = Math.max(0, proctoringConfig.faceMissingThresholdMs - elapsed);
                setRemainingMs(remaining);
                setMessage(remaining > 0 ? `Warning in ${Math.ceil(remaining / 1000)} seconds` : "Face missing warning");
              }

              if (elapsed > proctoringConfig.faceMissingThresholdMs && !missingWarnedRef.current) {
                missingWarnedRef.current = true;
                const eventId = createEpisodeId("face_missing_event");
                const warning = {
                  eventId,
                  episodeId: missingEpisodeRef.current,
                  eventType: "FACE_MISSING",
                  durationMs: Math.round(elapsed),
                  metadata: { detection_confidence_threshold: proctoringConfig.minimumFaceConfidence },
                  contributesWarning: true,
                  eventStatus: "confirmed",
                };
                persistRef.current?.(warning);
                onWarningRef.current?.("Face missing for more than 60 seconds.", warning);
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
                onWarningRef.current?.("Multiple faces detected. Please ensure that only you are visible during the assessment.", warning);
              }
              if (!absentSinceRef.current) {
                absentSinceRef.current = null;
              }
              setStatus("multiple");
              setMessage("Multiple faces detected");
            }
          } catch {
            setStatus("detection_unavailable");
            setMessage("Face detection was temporarily unavailable.");
          }
        };

        intervalRef.current = window.setInterval(runDetection, proctoringConfig.detectionIntervalMs);
      } catch (error) {
        if (!disposed) {
          setStatus("camera_unavailable");
          setMessage(
            error?.name === "NotAllowedError"
              ? "Camera permission denied. Please allow camera access."
              : "Camera unavailable. Check the camera connection or close other apps using it.",
          );
          persistRef.current?.({
            eventId: createEpisodeId("camera"),
            episodeId: createEpisodeId("camera_episode"),
            eventType: "CAMERA_UNAVAILABLE",
            durationMs: 0,
            metadata: { reason: error?.name || "camera_unavailable" },
            contributesWarning: false,
            eventStatus: "technical",
          });
        }
      }
    };

    initialize();
    return () => {
      disposed = true;
      if (intervalRef.current) window.clearInterval(intervalRef.current);
      intervalRef.current = null;
      if (streamRef.current) streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      detectorRef.current = null;
      if (previewVideo) previewVideo.srcObject = null;
    };
  }, [active]);

  return { videoRef, status, message, remainingMs, warningCountDisplay, setWarningCountDisplay };
}
