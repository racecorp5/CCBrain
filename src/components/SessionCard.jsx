import React from 'react';

function SessionCard({ session, onFocus, onShowDetail }) {
  const {
    id,
    projectName,
    prompt,
    status,
    currentTask,
    progress,
    needsInput,
    isWorktree,
    worktreeBranch,
    inputQuestion
  } = session;

  return (
    <div className={`session-card ${needsInput ? 'needs-input' : ''}`}>
      <div className="card-header">
        <div className="card-title-row">
          <h3 className="card-title">{projectName}</h3>
          {isWorktree && (
            <span className="worktree-badge" title={`Branch: ${worktreeBranch}`}>worktree</span>
          )}
        </div>
        <span className={`status-badge ${status}`}>
          {status.replace(/_/g, ' ')}
        </span>
      </div>

      <p className="card-prompt">{prompt}</p>

      <div className="card-progress">
        <div className="progress-bar-bg">
          <div
            className={`progress-bar-fill ${status}`}
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      <div className="card-current-task">
        {needsInput && inputQuestion
          ? `Needs input: ${inputQuestion}`
          : currentTask || 'Waiting...'}
      </div>

      <div className="card-actions">
        <button
          className="btn btn-focus"
          onClick={() => onFocus(id)}
        >
          Focus
        </button>
        <button
          className="btn btn-details"
          onClick={() => onShowDetail(session)}
        >
          Details
        </button>
      </div>
    </div>
  );
}

export default SessionCard;
