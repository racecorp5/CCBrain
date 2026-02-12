import React from 'react';

function SessionDetail({ session, onClose, onDelete }) {
  const {
    projectName,
    prompt,
    status,
    completed = [],
    currentTask,
    remaining = [],
    blockers = [],
    startedAt,
    lastUpdate,
    isWorktree,
    worktreePath,
    worktreeBranch,
    project
  } = session;

  const formatTime = (timestamp) => {
    if (!timestamp) return 'N/A';
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now - date;
    const diffMins = Math.floor(diffMs / 60000);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays}d ago`;
  };

  const handleOverlayClick = (e) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  return (
    <div className="session-detail-overlay" onClick={handleOverlayClick}>
      <div className="session-detail">
        <div className="detail-header">
          <h2>{projectName}</h2>
          <div className="detail-header-actions">
            <button className="btn-delete" onClick={onDelete}>
              Delete
            </button>
            <button className="btn-close" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        <div className="detail-body">
          <div className="detail-section">
            <h3>Original Prompt</h3>
            <div className="detail-prompt">{prompt}</div>
          </div>

          {completed.length > 0 && (
            <div className="detail-section">
              <h3>Completed Tasks</h3>
              <ul className="detail-tasks">
                {completed.map((task, index) => (
                  <li key={index}>
                    <span className="task-icon completed">✓</span>
                    <span className="task-text completed">{task}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {currentTask && (
            <div className="detail-section">
              <h3>Current Task</h3>
              <ul className="detail-tasks">
                <li>
                  <span className="task-icon current">▶</span>
                  <span className="task-text current">{currentTask}</span>
                </li>
              </ul>
            </div>
          )}

          {remaining.length > 0 && (
            <div className="detail-section">
              <h3>Remaining Tasks</h3>
              <ul className="detail-tasks">
                {remaining.map((task, index) => (
                  <li key={index}>
                    <span className="task-icon pending">○</span>
                    <span className="task-text">{task}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {blockers.length > 0 && (
            <div className="detail-section">
              <h3>Blockers</h3>
              <ul className="detail-blockers">
                {blockers.map((blocker, index) => (
                  <li key={index}>{blocker}</li>
                ))}
              </ul>
            </div>
          )}

          {isWorktree && (
            <div className="detail-section">
              <h3>Worktree</h3>
              <div className="detail-worktree">
                <div className="meta-item">
                  <span className="meta-label">Branch</span>
                  <span className="meta-value mono">{worktreeBranch}</span>
                </div>
                <div className="meta-item">
                  <span className="meta-label">Path</span>
                  <span className="meta-value mono">{worktreePath}</span>
                </div>
                <div className="meta-item">
                  <span className="meta-label">Original Repo</span>
                  <span className="meta-value mono">{project}</span>
                </div>
              </div>
            </div>
          )}

          <div className="detail-section">
            <h3>Metadata</h3>
            <div className="detail-meta">
              <div className="meta-item">
                <span className="meta-label">Status</span>
                <span className={`status-badge ${status}`}>
                  {status.replace('_', ' ')}
                </span>
              </div>
              <div className="meta-item">
                <span className="meta-label">Last Update</span>
                <span className="meta-value">{formatTime(lastUpdate)}</span>
              </div>
              <div className="meta-item">
                <span className="meta-label">Started</span>
                <span className="meta-value">{formatTime(startedAt)}</span>
              </div>
              <div className="meta-item">
                <span className="meta-label">Tasks Complete</span>
                <span className="meta-value">
                  {completed.length} / {completed.length + remaining.length + (currentTask ? 1 : 0)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default SessionDetail;
