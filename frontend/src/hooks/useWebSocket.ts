import { useEffect, useRef, useState, useCallback } from 'react';
import { getAuthToken, getWsTicket } from '@/services/authApi';

export interface ClassroomWSMessage {
  type: 'board_note' | 'speech_input' | 'broadcast' | 'teacher_message' | 'student_response';
  text: string;
  source?: string;
  sender_mode?: string;
  [key: string]: unknown;
}

export function useWebSocket(mode: 'blind' | 'deaf' | 'teacher', classroomId = 'main_classroom') {
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [lastMessage, setLastMessage] = useState<ClassroomWSMessage | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<number | null>(null);

  const connect = useCallback(async () => {
    const token = getAuthToken();
    if (!token) {
      // Defer connection until user has authenticated
      setIsConnected(false);
      return;
    }

    // Derive WebSocket URL
    const envWs = import.meta.env.VITE_WS_URL;
    let wsBase = envWs;
    if (!wsBase) {
      const loc = window.location;
      const isHttps = loc.protocol === 'https:';
      wsBase = `${isHttps ? 'wss:' : 'ws:'}//${loc.hostname}:8000`;
    }

    // Obtain short-lived single-use ticket over HTTPS (avoids exposing JWT in URL / server logs)
    const ticket = await getWsTicket(classroomId);
    const authQuery = ticket
      ? `ticket=${encodeURIComponent(ticket)}`
      : `token=${encodeURIComponent(token)}`;

    const endpoint = mode === 'teacher'
      ? `/ws/teacher/${encodeURIComponent(classroomId)}?${authQuery}`
      : `/ws/student/${encodeURIComponent(mode)}?classroom_id=${encodeURIComponent(classroomId)}&${authQuery}`;

    const url = `${wsBase.replace(/\/+$/, '')}${endpoint}`;

    try {
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        setIsConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as ClassroomWSMessage;
          setLastMessage(parsed);
        } catch {
          setLastMessage({
            type: 'broadcast',
            text: event.data,
          });
        }
      };

      ws.onclose = () => {
        setIsConnected(false);
        // Exponential reconnect retry if still authorized
        if (getAuthToken()) {
          reconnectTimeoutRef.current = window.setTimeout(() => {
            connect();
          }, 4000);
        }
      };

      ws.onerror = () => {
        setIsConnected(false);
      };
    } catch {
      setIsConnected(false);
    }
  }, [mode, classroomId]);

  useEffect(() => {
    connect();

    return () => {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [connect]);

  const sendMessage = useCallback((msg: ClassroomWSMessage | Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg));
    }
  }, []);

  return { isConnected, lastMessage, sendMessage };
}
