import { useEffect, useRef, useState } from "react";

function isCopyShortcut(event) {
  return (event.ctrlKey || event.metaKey) && ["c", "x", "v"].includes(event.key.toLowerCase());
}

function isDevToolsShortcut(event) {
  const key = String(event.key || "").toLowerCase();
  if (event.key === "F12") return "f12";
  if ((event.ctrlKey || event.metaKey) && event.shiftKey && ["i", "j", "c"].includes(key)) {
    return `devtools_${key}`;
  }
  if ((event.ctrlKey || event.metaKey) && !event.shiftKey && key === "u") {
    return "view_source";
  }
  return null;
}

export function useClipboardRestriction({
  active,
  onRestrictedAction,
  allowInternalCopyPaste = false,
}) {
  const [noticeText, setNoticeText] = useState("");
  const [windowFocused, setWindowFocused] = useState(() => (
    typeof document !== "undefined" ? document.hasFocus() : true
  ));
  const lastNoticeRef = useRef(0);
  const lastBlurRef = useRef(0);
  const callbackRef = useRef(onRestrictedAction);

  useEffect(() => {
    callbackRef.current = onRestrictedAction;
  }, [onRestrictedAction]);

  useEffect(() => {
    if (!active) {
      return undefined;
    }

    const showNotice = (text) => {
      const now = Date.now();
      if (now - lastNoticeRef.current > 1800) {
        lastNoticeRef.current = now;
        setNoticeText(text);
        window.setTimeout(() => setNoticeText(""), 2600);
      }
    };

    const record = (actionType, target, message) => {
      if (message) showNotice(message);
      callbackRef.current?.({
        actionType,
        metadata: {
          target: target === "editor" ? "code_editor" : target,
          internal_copy_paste_allowed: allowInternalCopyPaste,
        },
      });
    };

    const restrictedTarget = (target) => {
      if (!(target instanceof Element)) return false;
      return Boolean(
        target.closest('[data-closed-book-restricted="true"], textarea, [contenteditable="true"], .code-editor-surface'),
      );
    };

    const onKeyDown = (event) => {
      const screenshotShortcut = event.key === "PrintScreen"
        || event.key === "Snapshot"
        || ((event.metaKey || event.ctrlKey) && event.shiftKey && ["3", "4", "5"].includes(event.key));
      if (screenshotShortcut) {
        event.preventDefault();
        record("screenshot_attempt", "assessment", null);
        return;
      }

      const devToolsAction = isDevToolsShortcut(event);
      if (devToolsAction) {
        event.preventDefault();
        record(
          "devtools_shortcut",
          "assessment",
          "Developer tools and page-inspection shortcuts are restricted during this assessment.",
        );
        return;
      }

      if (!restrictedTarget(event.target)) return;
      if (allowInternalCopyPaste && event.target.closest?.(".code-editor-surface")) return;
      if (isCopyShortcut(event) || (event.shiftKey && event.key === "Insert")) {
        event.preventDefault();
        record(
          isCopyShortcut(event) ? `keyboard_${event.key.toLowerCase()}` : "keyboard_shift_insert",
          "editor",
          "Copy, cut, and paste are disabled inside the assessment editor.",
        );
      }
    };

    const onPaste = (event) => {
      if (!restrictedTarget(event.target)) return;
      event.preventDefault();
      record("paste_event", "editor", "Pasting external content is disabled during this assessment.");
    };
    const onCopy = (event) => {
      if (!restrictedTarget(event.target)) return;
      event.preventDefault();
      record("copy_event", "editor", "Copying assessment content is disabled during this round.");
    };
    const onCut = (event) => {
      if (!restrictedTarget(event.target)) return;
      event.preventDefault();
      record("cut_event", "editor", "Cutting assessment content is disabled during this round.");
    };
    const onContextMenu = (event) => {
      if (!restrictedTarget(event.target)) return;
      event.preventDefault();
      record("context_menu", "editor", "Right-click context menu is disabled inside the assessment area.");
    };
    const onDrop = (event) => {
      if (!restrictedTarget(event.target)) return;
      event.preventDefault();
      record("external_drop", "editor", "Drag-and-drop into the assessment editor is disabled.");
    };
    const onDragOver = (event) => {
      if (restrictedTarget(event.target)) event.preventDefault();
    };

    const onBlur = () => {
      setWindowFocused(false);
      // Avoid logging duplicate window_blur if the tab itself is hidden (handled by Visibility API)
      if (document.visibilityState === "hidden") return;
      const now = Date.now();
      if (now - lastBlurRef.current > 2500) {
        lastBlurRef.current = now;
        record("window_blur", "assessment", "Assessment window lost focus. Keep your assessment window focused.");
      }
    };

    const onFocus = () => {
      setWindowFocused(true);
    };

    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("paste", onPaste, true);
    document.addEventListener("copy", onCopy, true);
    document.addEventListener("cut", onCut, true);
    document.addEventListener("contextmenu", onContextMenu, true);
    document.addEventListener("drop", onDrop, true);
    document.addEventListener("dragover", onDragOver, true);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);

    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("paste", onPaste, true);
      document.removeEventListener("copy", onCopy, true);
      document.removeEventListener("cut", onCut, true);
      document.removeEventListener("contextmenu", onContextMenu, true);
      document.removeEventListener("drop", onDrop, true);
      document.removeEventListener("dragover", onDragOver, true);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
    };
  }, [active, allowInternalCopyPaste]);

  return {
    noticeVisible: Boolean(active && noticeText),
    noticeText,
    windowFocused: active ? windowFocused : true,
  };
}
