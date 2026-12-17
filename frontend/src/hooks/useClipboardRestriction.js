import { useEffect, useRef, useState } from "react";

function isCopyShortcut(event) {
  return (event.ctrlKey || event.metaKey) && ["c", "x", "v"].includes(event.key.toLowerCase());
}

export function useClipboardRestriction({ active, onRestrictedAction, allowInternalCopyPaste = false }) {
  const [noticeVisible, setNoticeVisible] = useState(false);
  const lastNoticeRef = useRef(0);
  const callbackRef = useRef(onRestrictedAction);

  useEffect(() => {
    callbackRef.current = onRestrictedAction;
  }, [onRestrictedAction]);

  useEffect(() => {
    if (!active) {
      return undefined;
    }

    const showNotice = () => {
      const now = Date.now();
      if (now - lastNoticeRef.current > 2000) {
        lastNoticeRef.current = now;
        setNoticeVisible(true);
        window.setTimeout(() => setNoticeVisible(false), 2200);
      }
    };
    const record = (actionType, target) => {
      if (actionType !== "screenshot_attempt") showNotice();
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
      return Boolean(target.closest('[data-closed-book-restricted="true"], textarea, [contenteditable="true"], .code-editor-surface'));
    };

    const onKeyDown = (event) => {
      const screenshotShortcut = event.key === "PrintScreen"
        || event.key === "Snapshot"
        || ((event.metaKey || event.ctrlKey) && event.shiftKey && ["3", "4", "5"].includes(event.key));
      if (screenshotShortcut) {
        event.preventDefault();
        record("screenshot_attempt", "assessment");
        return;
      }
      if (!restrictedTarget(event.target)) return;
      if (allowInternalCopyPaste && event.target.closest?.(".code-editor-surface")) return;
      if (isCopyShortcut(event) || (event.shiftKey && event.key === "Insert")) {
        event.preventDefault();
        record(isCopyShortcut(event) ? `keyboard_${event.key.toLowerCase()}` : "keyboard_shift_insert", "editor");
      }
    };
    const onPaste = (event) => {
      if (!restrictedTarget(event.target)) return;
      event.preventDefault();
      record("paste_event", "editor");
    };
    const onCopy = (event) => {
      if (!restrictedTarget(event.target)) return;
      event.preventDefault();
      record("copy_event", "editor");
    };
    const onCut = (event) => {
      if (!restrictedTarget(event.target)) return;
      event.preventDefault();
      record("cut_event", "editor");
    };
    const onContextMenu = (event) => {
      if (!restrictedTarget(event.target)) return;
      event.preventDefault();
      record("context_menu", "editor");
    };
    const onDrop = (event) => {
      if (!restrictedTarget(event.target)) return;
      event.preventDefault();
      record("external_drop", "editor");
    };
    const onDragOver = (event) => {
      if (restrictedTarget(event.target)) event.preventDefault();
    };

    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("paste", onPaste, true);
    document.addEventListener("copy", onCopy, true);
    document.addEventListener("cut", onCut, true);
    document.addEventListener("contextmenu", onContextMenu, true);
    document.addEventListener("drop", onDrop, true);
    document.addEventListener("dragover", onDragOver, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("paste", onPaste, true);
      document.removeEventListener("copy", onCopy, true);
      document.removeEventListener("cut", onCut, true);
      document.removeEventListener("contextmenu", onContextMenu, true);
      document.removeEventListener("drop", onDrop, true);
      document.removeEventListener("dragover", onDragOver, true);
    };
  }, [active, allowInternalCopyPaste]);

  return { noticeVisible: active ? noticeVisible : false };
}
