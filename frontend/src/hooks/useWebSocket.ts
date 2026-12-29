import { useEffect, useRef, useState, useCallback } from 'react';
import { getAuthToken, getCurrentUser, getWsTicket } from '@/services/authApi';
import { API_ROOT, AUTH_SESSION_EVENT, CLASSROOM_EVENT, getSelectedClassroom } from '@/services/apiConfig';

export interface ClassroomWSMessage {
  type: 'board_note' | 'speech_input' | 'broadcast' | 'teacher_message' | 'student_response';
  text: string;
  source?: string;
  sender_mode?: string;
  [key: string]: unknown;
}

export function useWebSocket(mode: 'blind' | 'deaf' | 'teacher', classroomId?: string) {
  const [sessionVersion, setSessionVersion] = useState(0);
  const [isConnected, setIsConnected] = useState(false);
  const [lastMessage, setLastMessage] = useState<ClassroomWSMessage | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  useEffect(() => {
    const change = () => setSessionVersion(v => v + 1);
    window.addEventListener(AUTH_SESSION_EVENT, change);
    window.addEventListener(CLASSROOM_EVENT, change);
    window.addEventListener('storage', change);
    return () => { window.removeEventListener(AUTH_SESSION_EVENT, change); window.removeEventListener(CLASSROOM_EVENT, change); window.removeEventListener('storage', change); };
  }, []);
  useEffect(() => {
    let active = true;
    let retry: number | undefined;
    let ws: WebSocket | null = null;
    const user = getCurrentUser();
    const room = classroomId ?? getSelectedClassroom(user?.classrooms || []);
    setIsConnected(false);
    setLastMessage(null);
    if (!getAuthToken() || !user || !room || (mode === 'teacher' ? !['teacher','admin'].includes(user.role) : !['student','admin'].includes(user.role))) return;
    const retryLater = () => { if (active) retry = window.setTimeout(connect, 5000); };
    async function connect() {
      const ticket = await getWsTicket(room);
      if (!active) return;
      if (!ticket) { retryLater(); return; } // Never put a long-lived JWT in the URL.
      const base = (import.meta.env.VITE_WS_URL || API_ROOT.replace(/^http/, 'ws')).replace(/\/+$/, '');
      const endpoint = mode === 'teacher'
        ? `/ws/teacher/${encodeURIComponent(room)}?ticket=${encodeURIComponent(ticket)}`
        : `/ws/student/${mode}?classroom_id=${encodeURIComponent(room)}&ticket=${encodeURIComponent(ticket)}`;
      try {
        ws = new WebSocket(base + endpoint);
        wsRef.current = ws;
        ws.onopen = () => { if (active) setIsConnected(true); };
        ws.onmessage = e => {
          if (!active) return;
          try { setLastMessage(JSON.parse(e.data)); }
          catch { setLastMessage({ type: 'broadcast', text: String(e.data) }); }
        };
        ws.onerror = () => { if (active) setIsConnected(false); };
        ws.onclose = e => {
          if (!active) return;
          setIsConnected(false);
          if (getAuthToken() && e.code !== 1008) retryLater();
        };
      } catch { retryLater(); }
    }
    void connect();
    return () => {
      active = false;
      window.clearTimeout(retry);
      if (ws) { ws.onclose = null; ws.onmessage = null; ws.close(); }
      wsRef.current = null;
    };
  }, [mode, classroomId, sessionVersion]);

  const sendMessage = useCallback((msg: ClassroomWSMessage | Record<string, unknown>): boolean => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return false;
    wsRef.current.send(JSON.stringify(msg)); return true;
  }, []);
  return { isConnected, lastMessage, sendMessage };
}
