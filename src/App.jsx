import React, { useState, useEffect, useCallback, useRef } from 'react';
import Dashboard from './components/Dashboard';
import SessionDetail from './components/SessionDetail';
import NewSessionModal from './components/NewSessionModal';
import ImportModal from './components/ImportModal';

const WS_URL = `ws://${window.location.hostname}:3848/ws`;
const API_BASE = '/api';

function App() {
  const [sessions, setSessions] = useState([]);
  const [ws, setWs] = useState(null);
  const [selectedSession, setSelectedSession] = useState(null);
  const [showNewSessionModal, setShowNewSessionModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState('connecting');
  const wsRef = useRef(null);
  const pollIntervalRef = useRef(null);

  // Fetch initial sessions
  const fetchSessions = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE}/sessions`);
      if (response.ok) {
        const data = await response.json();
        setSessions(data);
      }
    } catch (error) {
      console.error('Failed to fetch sessions:', error);
    }
  }, []);

  // WebSocket connection
  useEffect(() => {
    fetchSessions();

    const connectWebSocket = () => {
      const websocket = new WebSocket(WS_URL);
      wsRef.current = websocket;

      websocket.onopen = () => {
        console.log('WebSocket connected');
        setConnectionStatus('connected');
      };

      websocket.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);

          if (message.type === 'session_added' && message.session) {
            setSessions(prev => {
              const exists = prev.find(s => s.id === message.session.id);
              if (exists) return prev.map(s => s.id === message.session.id ? message.session : s);
              return [...prev, message.session];
            });
          } else if (message.type === 'session_updated' && message.session) {
            setSessions(prev =>
              prev.map(s => s.id === message.session.id ? message.session : s)
            );
            // Also update selected session if it's the one that changed
            setSelectedSession(sel =>
              sel?.id === message.session.id ? message.session : sel
            );
          } else if (message.type === 'session_removed' && message.sessionId) {
            setSessions(prev => prev.filter(s => s.id !== message.sessionId));
            setSelectedSession(sel =>
              sel?.id === message.sessionId ? null : sel
            );
          }
        } catch (error) {
          console.error('Failed to parse WebSocket message:', error);
        }
      };

      websocket.onerror = (error) => {
        console.error('WebSocket error:', error);
        setConnectionStatus('error');
      };

      websocket.onclose = () => {
        console.log('WebSocket disconnected, reconnecting...');
        setConnectionStatus('disconnected');
        setTimeout(connectWebSocket, 3000);
      };

      setWs(websocket);
    };

    connectWebSocket();

    return () => {
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [fetchSessions]);

  // Poll for session updates every 3 seconds as reliable baseline
  useEffect(() => {
    pollIntervalRef.current = setInterval(() => {
      fetchSessions();
    }, 3000);

    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
      }
    };
  }, [fetchSessions]);

  const handleFocusSession = async (sessionId) => {
    try {
      await fetch(`${API_BASE}/sessions/${sessionId}/focus`, { method: 'POST' });
    } catch (error) {
      console.error('Failed to focus session:', error);
    }
  };

  const handleDeleteSession = async (sessionId) => {
    try {
      await fetch(`${API_BASE}/sessions/${sessionId}`, { method: 'DELETE' });
      setSessions(prev => prev.filter(s => s.id !== sessionId));
      if (selectedSession?.id === sessionId) {
        setSelectedSession(null);
      }
    } catch (error) {
      console.error('Failed to delete session:', error);
    }
  };

  const handleCreateSession = async (project, prompt) => {
    const response = await fetch(`${API_BASE}/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project, prompt })
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({ error: 'Unknown error' }));
      throw new Error(err.error || 'Failed to create session');
    }

    const newSession = await response.json();
    setSessions(prev => {
      const exists = prev.find(s => s.id === newSession.id);
      if (exists) return prev;
      return [...prev, newSession];
    });
    setShowNewSessionModal(false);
  };

  const handleImportSession = async (project, description) => {
    const response = await fetch(`${API_BASE}/sessions/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project, description })
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({ error: 'Unknown error' }));
      throw new Error(err.error || 'Failed to import session');
    }

    const newSession = await response.json();
    setSessions(prev => {
      const exists = prev.find(s => s.id === newSession.id);
      if (exists) return prev;
      return [...prev, newSession];
    });
  };

  return (
    <div className="app">
      <header className="app-header">
        <div className="header-left">
          <h1 className="app-title">CC Control Tower</h1>
          <div className={`connection-indicator ${connectionStatus}`}>
            <span className="dot"></span>
            <span className="label">{connectionStatus}</span>
          </div>
        </div>
        <div className="header-right">
          <span className="session-count">{sessions.length} session{sessions.length !== 1 ? 's' : ''}</span>
          <button
            className="btn-import-session"
            onClick={() => setShowImportModal(true)}
          >
            Import
          </button>
          <button
            className="btn-new-session"
            onClick={() => setShowNewSessionModal(true)}
          >
            + New Window
          </button>
        </div>
      </header>

      <main className="app-main">
        <Dashboard
          sessions={sessions}
          onFocus={handleFocusSession}
          onShowDetail={setSelectedSession}
        />
      </main>

      {selectedSession && (
        <SessionDetail
          session={selectedSession}
          onClose={() => setSelectedSession(null)}
          onDelete={() => handleDeleteSession(selectedSession.id)}
        />
      )}

      {showNewSessionModal && (
        <NewSessionModal
          onClose={() => setShowNewSessionModal(false)}
          onCreate={handleCreateSession}
        />
      )}

      {showImportModal && (
        <ImportModal
          onClose={() => setShowImportModal(false)}
          onImport={handleImportSession}
        />
      )}
    </div>
  );
}

export default App;
