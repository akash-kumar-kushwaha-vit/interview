import { motion as Motion } from "motion/react";
import { Bot, User } from "lucide-react";
import { MOTION_EASE } from "../utils/motion";

export default function ChatMessage({ role, content, streaming }) {
  const isUser = role === "user";

  return (
    <Motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: MOTION_EASE }}
      className={`flex items-start gap-2.5 ${isUser ? "flex-row-reverse" : ""}`}
    >
      <div
        className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border text-xs font-semibold ${
          isUser
            ? "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]"
            : "border-[rgba(99,102,241,0.3)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
        }`}
        aria-hidden="true"
      >
        {isUser ? <User size={14} /> : <Bot size={15} />}
      </div>

      <div
        className={`max-w-[82%] rounded-[14px] px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap break-words ${
          isUser
            ? "rounded-tr-[4px] border border-[rgba(99,102,241,0.28)] bg-[var(--accent-soft)] text-[var(--text-heading)]"
            : "rounded-tl-[4px] border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text)]"
        }`}
      >
        {content}
        {streaming && (
          <span
            className="ml-1 inline-block h-3.5 w-0.5 align-middle bg-[var(--primary)] animate-pulse"
            aria-hidden="true"
          />
        )}
      </div>
    </Motion.div>
  );
}
