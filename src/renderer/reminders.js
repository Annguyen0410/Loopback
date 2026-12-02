/**
 * `/remind <khi> <nội dung>` — the composer's slash command for local
 * reminders. Parsing of the time spec happens in main (src/main/reminders.js);
 * this module only recognises the command, sends it, and confirms in the chat.
 *
 *   /remind 15m mua cà phê      → fires in 15 minutes
 *   /remind 2h nộp báo cáo      → fires in 2 hours
 *   /remind 09:30 họp team      → fires at 09:30 (today, or tomorrow if past)
 *
 * The confirmation is a normal chat message, so the reminder's text lives in
 * the history even after it has fired.
 */

import { state } from "./state.js";
import { addMessage } from "./messages.js";
import { toast } from "./toast.js";

const SLASH = /^\/remind\s+(\S+)\s+([\s\S]+)$/i;

export function isRemindSlash(text) {
  return /^\/remind(\s|$)/i.test(String(text || "").trim());
}

export async function tryRemindSlash(text) {
  const m = String(text || "").trim().match(SLASH);
  if (!m) return false;
  const [, spec, body] = m;
  try {
    const res = await window.api.reminders.add({ text: body.trim(), spec, chatId: state.activeChatId });
    if (!res || !res.ok) {
      toast('Reminder not set — try /remind 15m … or /remind 09:30 …');
      return true;
    }
    const when = new Date(res.reminder.dueAt);
    const label = when.toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit", day: "numeric", month: "numeric" });
    await addMessage("⏰ Reminder set for " + label + ": " + body.trim(), []);
    toast("Reminder set — " + label);
    return true;
  } catch {
    toast("Reminder could not be saved");
    return true;
  }
}
