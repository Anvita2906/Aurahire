import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import api from "@/lib/api";
import { toast } from "sonner";
import { Send, X, MessageCircle } from "lucide-react";

export default function MessagesPanel({ applicationId, currentUserId, onClose, title }) {
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const endRef = useRef();
  const wsRef = useRef(null);

  const load = async () => {
    try {
      const { data } = await api.get(`/applications/${applicationId}/messages`);
      setMessages(data);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let ws;
    let mounted = true;
    const token = localStorage.getItem("ah_token");
    const httpBase = process.env.REACT_APP_BACKEND_URL || "";
    const wsBase = httpBase.replace(/^http/, "ws");

    // initial load via REST
    api.get(`/applications/${applicationId}/messages`)
      .then(({ data }) => { if (mounted) setMessages(data); })
      .finally(() => mounted && setLoading(false));

    // open WS for live updates
    try {
      ws = new WebSocket(`${wsBase}/api/ws/messages/${applicationId}?token=${token}`);
      ws.onmessage = (e) => {
        const msg = JSON.parse(e.data);
        setMessages((prev) => prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]);
      };
      wsRef.current = ws;
    } catch { /* ignore */ }

    return () => { mounted = false; ws && ws.close(); };
  }, [applicationId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const send = async () => {
    const text = draft.trim();
    if (!text) return;
    setSending(true);
    try {
      if (wsRef.current && wsRef.current.readyState === 1) {
        wsRef.current.send(JSON.stringify({ text }));
        setDraft("");
      } else {
        const { data } = await api.post(`/applications/${applicationId}/messages`, { text });
        setMessages((p) => [...p, data]);
        setDraft("");
      }
    } catch {
      toast.error("Send failed");
    } finally {
      setSending(false);
    }
  };

  return (
    <div onClick={onClose} className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6">
      <motion.div
        initial={{ opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        onClick={(e) => e.stopPropagation()}
        className="bg-zinc-950 border border-white/10 rounded-t-2xl sm:rounded-2xl w-full max-w-lg h-[80vh] sm:h-[600px] flex flex-col"
        data-testid="messages-panel"
      >
        <div className="flex items-center justify-between p-5 border-b border-white/10">
          <div className="flex items-center gap-2">
            <MessageCircle className="h-4 w-4 text-zinc-400" />
            <h3 className="font-display text-lg text-white tracking-tight">{title || "Messages"}</h3>
          </div>
          <button onClick={onClose} data-testid="close-messages" className="text-zinc-500 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {loading && <div className="text-zinc-500 text-xs">Loading...</div>}
          {!loading && messages.length === 0 && (
            <div className="text-center text-zinc-500 text-sm py-12">
              No messages yet. Say hi.
            </div>
          )}
          {messages.map((m) => {
            const mine = m.sender_id === currentUserId;
            return (
              <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <div
                  data-testid={`message-${m.id}`}
                  className={`max-w-[78%] rounded-2xl px-3.5 py-2 ${
                    mine
                      ? "bg-white text-zinc-900"
                      : "bg-zinc-900 border border-white/10 text-zinc-100"
                  }`}
                >
                  {!mine && (
                    <div className="text-[10px] uppercase tracking-[0.18em] text-zinc-500 font-bold mb-0.5">
                      {m.sender_name} · {m.sender_role}
                    </div>
                  )}
                  <div className="text-sm leading-relaxed whitespace-pre-wrap">{m.text}</div>
                </div>
              </div>
            );
          })}
          <div ref={endRef} />
        </div>

        <div className="p-4 border-t border-white/10 flex items-center gap-2">
          <textarea
            data-testid="message-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
            placeholder="Write a message..."
            rows={1}
            className="flex-1 bg-zinc-900 border border-white/10 focus:border-white/30 rounded-xl px-3 py-2 text-sm text-white placeholder:text-zinc-600 outline-none resize-none"
          />
          <button
            data-testid="send-message-btn"
            onClick={send}
            disabled={sending || !draft.trim()}
            className="bg-white text-zinc-900 h-9 w-9 rounded-full flex items-center justify-center hover:bg-zinc-200 disabled:opacity-50 transition-colors"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </motion.div>
    </div>
  );
}
