import React, { useState, useEffect } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import { motion, Reorder } from 'framer-motion';
import { Trash2, GripVertical, Save, X, RotateCw, ZoomIn, ZoomOut, Type, Square, Eraser, PenTool, MousePointer2, ChevronLeft, ChevronRight, FileText } from 'lucide-react';
import SignaturePad from './SignaturePad';
import axios from 'axios';

// Set up worker for react-pdf
pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

const PdfEditor = ({ file, pageMetadata, onSave, onCancel }) => {
  const [numPages, setNumPages] = useState(null);
  const [pages, setPages] = useState([]);
  const [scale, setScale] = useState(0.5);
  const [loading, setLoading] = useState(false);
  const [overlays, setOverlays] = useState([]); // { id, pageIndex, type, x, y, width, height, content, fontSize, color }
  const [activeTool, setActiveTool] = useState('move'); // 'move', 'text', 'whiteout', 'signature'
  const [showSignaturePad, setShowSignaturePad] = useState(false);
  const [selectedOverlay, setSelectedOverlay] = useState(null);
  const [currentPage, setCurrentPage] = useState(0);
  const [focusedSource, setFocusedSource] = useState(null); // Label of the source being focused
  const [activeColor, setActiveColor] = useState('#000000');
  const sourcesPerPage = 20;

  useEffect(() => {
    if (numPages) {
      setPages(Array.from({ length: numPages }, (_, i) => i));
    }
  }, [numPages]);

  const onDocumentLoadSuccess = ({ numPages }) => {
    setNumPages(numPages);
  };

  const removePage = (index) => {
    setPages(pages.filter((_, i) => i !== index));
  };

  const totalPages = pages.length;
  
  // Group pages by source
  const groupedPages = [];
  if (pageMetadata && pageMetadata.length > 0) {
    let currentGroup = null;
    pages.forEach((pageIndex) => {
      const metadata = pageMetadata[pageIndex];
      const label = metadata?.sourceLabel || 'Unknown Source';
      
      if (!currentGroup || currentGroup.label !== label) {
        currentGroup = { label, pages: [], sourceUrl: metadata?.sourceUrl };
        groupedPages.push(currentGroup);
      }
      currentGroup.pages.push(pageIndex);
    });
  } else {
    // Fallback if no metadata
    groupedPages.push({ label: 'Document', pages: [...pages] });
  }

  const numChunks = Math.ceil(groupedPages.length / sourcesPerPage);
  const currentGroups = groupedPages.slice(currentPage * sourcesPerPage, (currentPage + 1) * sourcesPerPage);

  const handlePageClick = (pageIndex, e) => {
    if (activeTool === 'move') return;

    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;

    if (activeTool === 'text') {
      const content = prompt('Enter text:');
      if (content) {
        setOverlays([...overlays, {
          id: Date.now(),
          pageIndex,
          type: 'text',
          x, y,
          content,
          fontSize: 14,
          color: activeColor
        }]);
      }
    } else if (activeTool === 'whiteout') {
      setOverlays([...overlays, {
        id: Date.now(),
        pageIndex,
        type: 'whiteout',
        x, y,
        width: 10,
        height: 5,
        color: activeColor === '#000000' ? '#ffffff' : activeColor // Default to white if black is selected
      }]);
    } else if (activeTool === 'signature') {
      setSelectedOverlay({ pageIndex, x, y });
      setShowSignaturePad(true);
    }
  };

  const handleSignatureSave = (dataUrl) => {
    setOverlays([...overlays, {
      id: Date.now(),
      pageIndex: selectedOverlay.pageIndex,
      type: 'signature',
      x: selectedOverlay.x,
      y: selectedOverlay.y,
      content: dataUrl,
      width: 15,
      height: 8
    }]);
    setShowSignaturePad(false);
    setSelectedOverlay(null);
  };

  const removeOverlay = (id) => {
    setOverlays(overlays.filter(o => o.id !== id));
  };

  const handleSave = async () => {
    setLoading(true);
    const formData = new FormData();
    formData.append('pdfFile', file);
    formData.append('pageLayout', JSON.stringify(pages));
    formData.append('overlays', JSON.stringify(overlays));

    try {
      const response = await axios.post('http://localhost:8080/edit', formData, {
        responseType: 'blob'
      });
      onSave(response.data);
    } catch (error) {
      console.error('Error saving edited PDF:', error);
      alert('Failed to save edited PDF.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className="editor-container"
    >
      <div className="editor-header">
        <div className="editor-controls">
          <button 
            className={`tool-btn ${activeTool === 'move' ? 'active' : ''}`} 
            onClick={() => setActiveTool('move')} title="Move/Reorder Pages"
          >
            <MousePointer2 size={18} />
          </button>
          <div className="divider"></div>
          <button 
            className={`tool-btn ${activeTool === 'text' ? 'active' : ''}`} 
            onClick={() => setActiveTool('text')} title="Add Text"
          >
            <Type size={18} />
          </button>
          <button 
            className={`tool-btn ${activeTool === 'whiteout' ? 'active' : ''}`} 
            onClick={() => setActiveTool('whiteout')} title="Whiteout"
          >
            <Square size={18} />
          </button>
          <button 
            className={`tool-btn ${activeTool === 'signature' ? 'active' : ''}`} 
            onClick={() => setActiveTool('signature')} title="Add Signature"
          >
            <PenTool size={18} />
          </button>
          
          <div className="divider"></div>
          <button onClick={() => setScale(s => Math.max(0.2, s - 0.1))}><ZoomOut size={18} /></button>
          <span>{Math.round(scale * 100)}%</span>
          <button onClick={() => setScale(s => Math.min(1, s + 0.1))}><ZoomIn size={18} /></button>
          
          <div className="divider"></div>
          <input 
            type="color" 
            value={activeColor} 
            onChange={(e) => setActiveColor(e.target.value)}
            className="color-picker"
            title="Choose Color"
          />

          <div className="divider"></div>
          <div className="pagination-controls">
            <button 
              disabled={currentPage === 0} 
              onClick={() => setCurrentPage(p => p - 1)}
              className="tool-btn"
            >
              <ChevronLeft size={18} />
            </button>
            <span style={{ minWidth: '80px', textAlign: 'center' }}>
              Sources {currentPage * sourcesPerPage + 1} - {Math.min((currentPage + 1) * sourcesPerPage, groupedPages.length)}
            </span>
            <button 
              disabled={currentPage >= numChunks - 1} 
              onClick={() => setCurrentPage(p => p + 1)}
              className="tool-btn"
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
        <div className="editor-actions">
          <button className="btn-secondary" onClick={onCancel}>
            <X size={18} /> Cancel
          </button>
          <button className="btn-merge" onClick={handleSave} disabled={loading || pages.length === 0}>
            {loading ? 'Processing...' : <><Save size={18} /> Flatten & Save</>}
          </button>
        </div>
      </div>

      {/* Hidden document to get page count */}
      <div style={{ display: 'none' }}>
        <Document file={file} onLoadSuccess={onDocumentLoadSuccess} />
      </div>

      <div className="thumbnail-grid-container">
        {focusedSource && (
          <button className="btn-secondary back-btn" onClick={() => {setFocusedSource(null); setScale(0.5);}}>
            <ChevronLeft size={18} /> Back to All Sources
          </button>
        )}
        <div className={`grouped-grid ${focusedSource ? 'focused' : ''}`}>
          {(focusedSource ? groupedPages.filter(g => g.label === focusedSource) : currentGroups).map((group, gIdx) => (
            <div key={group.label + gIdx} className="source-box">
              <div className="source-box-header">
                <div className="source-title-group">
                  <FileText size={20} className="source-icon" />
                  <div className="source-details">
                    <span className="source-label-prefix">BARCODE / NAME</span>
                    <h3 className="source-label">{group.label}</h3>
                  </div>
                </div>
                <span className="source-count">{group.pages.length} Pages</span>
                {!focusedSource && <span className="hint-text">Double-click to focus</span>}
              </div>
              <div className="source-pages">
                {group.pages.map((pageIndex) => (
                  <PageItem 
                    key={pageIndex} 
                    pageIndex={pageIndex} 
                    file={file} 
                    scale={focusedSource ? Math.max(scale, 1) : scale} 
                    onRemove={() => removePage(pages.indexOf(pageIndex))}
                    onDocumentLoadSuccess={onDocumentLoadSuccess}
                    overlays={overlays.filter(o => o.pageIndex === pageIndex)}
                    onRemoveOverlay={removeOverlay}
                    onClick={(e) => handlePageClick(pageIndex, e)}
                    onDoubleClick={() => {setFocusedSource(group.label); setScale(1);}}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      
      {showSignaturePad && (
        <SignaturePad 
          onSave={handleSignatureSave} 
          onCancel={() => setShowSignaturePad(false)} 
        />
      )}

      <style>{`
        .tool-btn {
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid var(--glass-border);
          color: var(--text-muted);
          padding: 0.5rem;
          border-radius: 8px;
          cursor: pointer;
          transition: all 0.2s;
        }
        .tool-btn.active {
          background: var(--primary);
          color: white;
          border-color: var(--primary);
        }
        .source-box {
          background: rgba(255, 255, 255, 0.03);
          border: 1px solid var(--glass-border);
          border-radius: 12px;
          padding: 1.5rem;
          margin-bottom: 2rem;
        }
        .source-box-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 2rem;
          padding-bottom: 1rem;
          border-bottom: 1px solid var(--glass-border);
        }
        .source-title-group {
          display: flex;
          align-items: center;
          gap: 1rem;
        }
        .source-icon {
          color: var(--secondary);
          background: rgba(255, 111, 0, 0.1);
          padding: 8px;
          border-radius: 10px;
        }
        .source-details {
          display: flex;
          flex-direction: column;
        }
        .source-label-prefix {
          font-size: 0.65rem;
          font-weight: 700;
          letter-spacing: 0.1em;
          color: var(--secondary);
          opacity: 0.8;
          margin-bottom: 2px;
        }
        .source-label {
          font-weight: 700;
          font-size: 1.2rem;
          margin: 0;
          color: white;
        }
        .source-count {
          font-size: 0.8rem;
          background: rgba(255, 255, 255, 0.1);
          padding: 0.2rem 0.6rem;
          border-radius: 20px;
          color: var(--text-muted);
        }
        .source-pages {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
          gap: 1.5rem;
        }
        .grouped-grid.focused .source-pages {
          grid-template-columns: 1fr;
          max-width: 900px;
          margin: 0 auto;
        }
        .color-picker {
          width: 32px;
          height: 32px;
          padding: 0;
          border: 1px solid var(--glass-border);
          border-radius: 4px;
          background: none;
          cursor: pointer;
        }
        .hint-text {
          font-size: 0.7rem;
          color: var(--text-muted);
          font-style: italic;
        }
        .back-btn {
          margin-bottom: 1rem;
          align-self: flex-start;
        }
        .pagination-controls {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          background: rgba(255, 255, 255, 0.05);
          padding: 0.25rem 0.5rem;
          border-radius: 10px;
          border: 1px solid var(--glass-border);
        }
        .pagination-controls button:disabled {
          opacity: 0.3;
          cursor: not-allowed;
        }
        .divider {
          width: 1px;
          height: 24px;
          background: var(--glass-border);
          margin: 0 0.5rem;
        }
        .overlay-item {
          position: absolute;
          z-index: 10;
          cursor: pointer;
          border: 1px dashed transparent;
        }
        .overlay-item:hover {
          border-color: var(--primary);
        }
        .overlay-text {
          white-space: nowrap;
          pointer-events: none;
        }
        .overlay-whiteout {
          background: white;
          box-shadow: 0 0 4px rgba(0,0,0,0.1);
        }
        .overlay-signature img {
          width: 100%;
          height: 100%;
          object-fit: contain;
          pointer-events: none;
        }
        .overlay-delete {
          position: absolute;
          top: -10px;
          right: -10px;
          background: var(--error);
          color: white;
          border-radius: 50%;
          width: 18px;
          height: 18px;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 10px;
          opacity: 0;
          transition: opacity 0.2s;
        }
        .overlay-item:hover .overlay-delete {
          opacity: 1;
        }
      `}</style>
    </motion.div>
  );
};

const PageItem = ({ pageIndex, file, scale, onRemove, onDocumentLoadSuccess, overlays, onRemoveOverlay, onClick, onDoubleClick }) => {
  return (
    <div className="thumbnail-item-wrapper" style={{ position: 'relative' }}>
      <div className="thumbnail-card" onClick={onClick} onDoubleClick={onDoubleClick}>
        <div className="thumbnail-header">
          <GripVertical size={16} className="drag-handle" />
          <span>Page {pageIndex + 1}</span>
          <Trash2 
            size={16} 
            className="remove-btn" 
            onClick={(e) => { e.stopPropagation(); onRemove(); }} 
          />
        </div>
        <div className="thumbnail-preview" style={{ position: 'relative' }}>
          <Document file={file} onLoadSuccess={onDocumentLoadSuccess}>
            <Page 
              pageNumber={pageIndex + 1} 
              scale={scale} 
              renderTextLayer={false}
              renderAnnotationLayer={false}
            />
          </Document>
          
          {overlays.map(overlay => (
            <div 
              key={overlay.id}
              className={`overlay-item overlay-${overlay.type}`}
              style={{
                top: `${overlay.y}%`,
                left: `${overlay.x}%`,
                width: overlay.width ? `${overlay.width}%` : 'auto',
                height: overlay.height ? `${overlay.height}%` : 'auto',
                fontSize: overlay.fontSize ? `${overlay.fontSize * scale}px` : 'inherit',
                color: overlay.color || 'inherit'
              }}
              onClick={(e) => { e.stopPropagation(); }}
            >
              {overlay.type === 'text' && <span className="overlay-text">{overlay.content}</span>}
              {overlay.type === 'signature' && <img src={overlay.content} alt="Signature" />}
              {overlay.type === 'whiteout' && <div className="overlay-whiteout" style={{ width: '100%', height: '100%' }}></div>}
              <div className="overlay-delete" onClick={() => onRemoveOverlay(overlay.id)}>X</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default PdfEditor;
