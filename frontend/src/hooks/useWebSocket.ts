import { useEffect, useRef, useState, useCallback } from 'react';

export interface ClassroomWSMessage {
  type: 'board_note' | 'speech_input' | 'broadcast';
  text: string;
  source?: string;
  sender_mode?: string;
}

export function useWebSocket(mode: 'blind' | 'deaf' | 'teacher') {
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [lastMessage, setLastMessage] = useState<ClassroomWSMessage | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<number | null>(null);

  const connect = useCallback(() => {
    // Derive WebSocket URL
    const envWs = import.meta.env.VITE_WS_URL;
    let wsBase = envWs;
    if (!wsBase) {
      const loc = window.location;
      const isHttps = loc.protocol === 'https:';
      wsBase = `${isHttps ? 'wss:' : 'ws:'}//${loc.hostname}:8000`;
    }

    const url = `${wsBase.replace(/\/+$/, '')}/ws/student/${mode}`;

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
        // Exponential reconnect retry
        reconnectTimeoutRef.current = window.setTimeout(() => {
          connect();
        }, 4000);
      };

      ws.onerror = () => {
        setIsConnected(false);
      };
    } catch {
      setIsConnected(false);
    }
  }, [mode]);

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
