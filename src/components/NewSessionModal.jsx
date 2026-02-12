import React, { useState } from 'react';

function NewSessionModal({ onClose, onCreate }) {
  const [project, setProject] = useState('/Users/justinpruskowski/Documents/projects/brain');
  const [prompt, setPrompt] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!project.trim() || !prompt.trim()) return;

    setIsSubmitting(true);
    setError('');
    try {
      await onCreate(project.trim(), prompt.trim());
    } catch (err) {
      setError(err.message || 'Failed to create session');
      setIsSubmitting(false);
    }
  };

  const handleOverlayClick = (e) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  return (
    <div className="modal-overlay" onClick={handleOverlayClick}>
      <div className="modal">
        <div className="modal-header">
          <h2>New Claude Code Session</h2>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="form-group">
              <label htmlFor="project" className="form-label">
                Project Path
              </label>
              <input
                id="project"
                type="text"
                className="form-input"
                placeholder="/path/to/project"
                value={project}
                onChange={(e) => setProject(e.target.value)}
                autoFocus
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="prompt" className="form-label">
                Prompt
              </label>
              <textarea
                id="prompt"
                className="form-textarea"
                placeholder="What should Claude Code build?"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                required
              />
            </div>
          </div>

          {error && <div className="modal-error">{error}</div>}
          <div className="modal-footer">
            <button
              type="button"
              className="btn-cancel"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-submit"
              disabled={isSubmitting || !project.trim() || !prompt.trim()}
            >
              {isSubmitting ? 'Creating...' : 'Create Session'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default NewSessionModal;
