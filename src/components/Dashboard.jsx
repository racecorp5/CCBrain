import React from 'react';
import SessionCard from './SessionCard';

function Dashboard({ sessions, onFocus, onShowDetail }) {
  if (sessions.length === 0) {
    return (
      <div className="dashboard">
        <div className="dashboard-empty">
          <h2>No active sessions</h2>
          <p>Click "+ New Window" to start a new Claude Code session</p>
        </div>
      </div>
    );
  }

  return (
    <div className="dashboard">
      <div className="sessions-grid">
        {sessions.map(session => (
          <SessionCard
            key={session.id}
            session={session}
            onFocus={onFocus}
            onShowDetail={onShowDetail}
          />
        ))}
      </div>
    </div>
  );
}

export default Dashboard;
