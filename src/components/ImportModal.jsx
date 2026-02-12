import React, { useState, useEffect } from 'react';

function ImportModal({ onClose, onImport }) {
  const [detected, setDetected] = useState([]);
  const [scanning, setScanning] = useState(true);
  const [manualProject, setManualProject] = useState('/Users/justinpruskowski/Documents/projects/brain');
  const [manualDescription, setManualDescription] = useState('');
  const [importing, setImporting] = useState(null);
  const [error, setError] = useState('');
  const [showManual, setShowManual] = useState(false);

  useEffect(() => {
    const detect = async () => {
      try {
        const response = await fetch('/api/sessions/detect', { method: 'POST' });
        if (response.ok) {
          const data = await response.json();
          setDetected(data);
        }
      } catch (err) {
        console.error('Detection failed:', err);
      }
      setScanning(false);
    };
    detect();
  }, []);

  const handleImport = async (project, description) => {
    setImporting(project);
    setError('');
    try {
      await onImport(project, description);
      // Remove from detected list
      setDetected(prev => prev.filter(d => d.cwd !== project));
      setImporting(null);
    } catch (err) {
      setError(err.message);
      setImporting(null);
    }
  };

  const handleManualImport = async (e) => {
    e.preventDefault();
    if (!manualProject.trim()) return;
    await handleImport(manualProject.trim(), manualDescription.trim());
    setManualProject('/Users/justinpruskowski/Documents/projects/brain');
    setManualDescription('');
  };

  const handleOverlayClick = (e) => {
    if (e.target === e.currentTarget) onClose();
  };

  return (
    <div className="modal-overlay" onClick={handleOverlayClick}>
      <div className="modal import-modal">
        <div className="modal-header">
          <h2>Import Running Sessions</h2>
        </div>

        <div className="modal-body">
          {/* Auto-detected section */}
          <div className="import-section">
            <h3 className="import-section-title">
              {scanning ? 'Scanning for Claude processes...' : 'Detected Claude Sessions'}
            </h3>

            {scanning && <div className="import-scanning">Scanning...</div>}

            {!scanning && detected.length === 0 && (
              <div className="import-empty">
                No untracked Claude sessions found.
              </div>
            )}

            {detected.map((proc) => (
              <div key={proc.pid} className="import-detected-item">
                <div className="import-detected-info">
                  <span className="import-detected-name">{proc.projectName}</span>
                  <span className="import-detected-path">{proc.cwd}</span>
                  <span className="import-detected-pid">PID {proc.pid}</span>
                </div>
                <button
                  className="btn btn-focus"
                  onClick={() => handleImport(proc.cwd, `Detected session (PID ${proc.pid})`)}
                  disabled={importing === proc.cwd}
                >
                  {importing === proc.cwd ? 'Importing...' : 'Import'}
                </button>
              </div>
            ))}
          </div>

          {/* Manual import */}
          <div className="import-section">
            <button
              className="import-manual-toggle"
              onClick={() => setShowManual(!showManual)}
            >
              {showManual ? 'Hide' : 'Manual Import'} — add a session by path
            </button>

            {showManual && (
              <form onSubmit={handleManualImport} className="import-manual-form">
                <div className="form-group">
                  <label htmlFor="import-project" className="form-label">Project Path</label>
                  <input
                    id="import-project"
                    type="text"
                    className="form-input"
                    value={manualProject}
                    onChange={(e) => setManualProject(e.target.value)}
                    placeholder="/path/to/project"
                    required
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="import-desc" className="form-label">Description (optional)</label>
                  <input
                    id="import-desc"
                    type="text"
                    className="form-input"
                    value={manualDescription}
                    onChange={(e) => setManualDescription(e.target.value)}
                    placeholder="What is this session working on?"
                  />
                </div>
                <button
                  type="submit"
                  className="btn btn-focus"
                  disabled={!manualProject.trim() || importing}
                >
                  Import
                </button>
              </form>
            )}
          </div>

          {error && <div className="modal-error">{error}</div>}
        </div>

        <div className="modal-footer">
          <button className="btn-cancel" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

export default ImportModal;
