import React, { useState, useRef } from 'react';
import axios from 'axios';
import { motion, AnimatePresence } from 'framer-motion';
import { FileUp, FileText, CheckCircle2, AlertCircle, Loader2, Download, X, Edit3, RefreshCw, Server } from 'lucide-react';
import { PDFDocument } from 'pdf-lib';
import Papa from 'papaparse';
import PdfEditor from './components/PdfEditor';
import './index.css';

const App = () => {
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState({ type: '', message: '' });
  const [progress, setProgress] = useState(0);
  const [mergedBlob, setMergedBlob] = useState(null);
  const [pageMetadata, setPageMetadata] = useState([]);
  const [showEditor, setShowEditor] = useState(false);
  const [mergeMode, setMergeMode] = useState('csv');
  const [folderPath, setFolderPath] = useState('');
  const [backendType, setBackendType] = useState(import.meta.env.VITE_DEFAULT_BACKEND || 'node');

  const apiUrl = backendType === 'node' 
    ? import.meta.env.VITE_API_URL_NODE 
    : import.meta.env.VITE_API_URL_JAVA;
  
  const fileInputRef = useRef(null);

  const handleFileChange = (e) => {
    const selectedFile = e.target.files[0];
    if (selectedFile && (selectedFile.type === 'text/csv' || selectedFile.name.endsWith('.csv'))) {
      setFile(selectedFile);
      setStatus({ type: '', message: '' });
      setMergedBlob(null);
    } else {
      setStatus({ type: 'error', message: 'Please select a valid CSV file.' });
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    const droppedFile = e.dataTransfer.files[0];
    if (droppedFile && droppedFile.name.endsWith('.csv')) {
      setFile(droppedFile);
      setStatus({ type: '', message: '' });
      setMergedBlob(null);
    }
  };

  const handleMerge = async () => {
    if (mergeMode === 'csv' && !file) return;
    if (mergeMode === 'folder' && !folderPath.trim()) return;

    setLoading(true);
    setStatus({ type: 'info', message: 'Initializing merge process...' });
    setProgress(10);

    try {
      let resultBlob;
      if (mergeMode === 'csv') {
        setStatus({ type: 'info', message: 'Parsing CSV locally...' });
        setProgress(15);

        // 1. Parse CSV in browser
        const csvData = await new Promise((resolve, reject) => {
          Papa.parse(file, {
            header: true,
            complete: (results) => resolve(results.data),
            error: (err) => reject(err)
          });
        });

        // 2. Identify URL column
        const firstRow = csvData[0];
        if (!firstRow) throw new Error('CSV is empty');
        const urlKey = Object.keys(firstRow).find(key => 
          key.toLowerCase().includes('url') || 
          key.toLowerCase().includes('link') || 
          key.toLowerCase().includes('pdf')
        );

        if (!urlKey) throw new Error('Could not find a PDF URL column in your CSV.');

        const urls = csvData
          .map(row => row[urlKey]?.trim())
          .filter(url => url && url.startsWith('http'));

        if (urls.length === 0) throw new Error('No valid PDF URLs found in the CSV.');

        // 3. Create a new PDF document
        const mergedPdf = await PDFDocument.create();
        const metadata = [];
        let processedCount = 0;

        for (let i = 0; i < csvData.length; i++) {
          const row = csvData[i];
          const url = row[urlKey]?.trim();
          if (!url || !url.startsWith('http')) continue;

          // Find both Barcode and Name
          const keys = Object.keys(row);
          const barcodeKey = keys.find(k => k.toLowerCase().includes('barcode'));
          const nameKey = keys.find(k => k.toLowerCase().includes('name'));
          
          const barcodeVal = row[barcodeKey]?.toString().trim() || '';
          const nameVal = row[nameKey]?.toString().trim() || '';
          
          let label = '';
          if (barcodeVal && nameVal) label = `${barcodeVal} - ${nameVal}`;
          else label = barcodeVal || nameVal || `Source ${i + 1}`;

          processedCount++;
          setStatus({ 
            type: 'info', 
            message: `Fetching and merging: ${processedCount}/${urls.length} (${label})...` 
          });
          setProgress(20 + Math.round((processedCount / csvData.length) * 75));

          try {
            const response = await axios.get(`${apiUrl}/fetch-pdf?url=${encodeURIComponent(url)}`, {
              responseType: 'arraybuffer'
            });

            const pdf = await PDFDocument.load(response.data);
            const pageIndices = pdf.getPageIndices();
            const copiedPages = await mergedPdf.copyPages(pdf, pageIndices);
            
            copiedPages.forEach(page => mergedPdf.addPage(page));
            
            // Track metadata for these pages
            pageIndices.forEach((_, idx) => {
              metadata.push({
                originalPageIndex: idx,
                sourceLabel: label,
                sourceUrl: url
              });
            });
          } catch (err) {
            console.warn(`Failed to process PDF ${processedCount}: ${url}`, err.message);
          }
        }

        setPageMetadata(metadata);
        const pdfBytes = await mergedPdf.save();
        resultBlob = new Blob([pdfBytes], { type: 'application/pdf' });

      } else {
        setStatus({ type: 'info', message: 'Reading and merging PDFs from folder...' });
        setProgress(50);
        
        const response = await axios.post(`${apiUrl}/merge-folder`, { folderPath }, {
          responseType: 'blob'
        });
        resultBlob = response.data;
      }

      setMergedBlob(resultBlob);
      setProgress(100);
      setStatus({ type: 'success', message: 'PDFs merged successfully!' });
      
      // Auto-download
      const url = window.URL.createObjectURL(resultBlob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', 'merged_documents.pdf');
      document.body.appendChild(link);
      link.click();
      link.remove();

    } catch (error) {
      console.error('Merge error:', error);
      
      let errorMessage = mergeMode === 'csv' 
        ? 'Failed to merge PDFs. Please check your CSV and try again.'
        : 'Failed to merge PDFs from folder. Please check the folder path and try again.';
        
      if (error.response && error.response.data instanceof Blob) {
        try {
          const text = await error.response.data.text();
          const json = JSON.parse(text);
          if (json.error) errorMessage = json.error;
        } catch (e) {
          console.error("Failed to parse error blob", e);
        }
      } else if (error.response && error.response.data && error.response.data.error) {
        errorMessage = error.response.data.error;
      }

      setStatus({ 
        type: 'error', 
        message: errorMessage
      });
      setProgress(0);
    } finally {
      setLoading(false);
    }
  };

  const handleEditorSave = (newBlob) => {
    const url = window.URL.createObjectURL(new Blob([newBlob]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'edited_document.pdf');
    document.body.appendChild(link);
    link.click();
    link.remove();
    
    setMergedBlob(newBlob);
    setShowEditor(false);
    setStatus({ type: 'success', message: 'Edited PDF saved and downloaded!' });
  };

  if (showEditor && mergedBlob) {
    return (
      <div className="app-container">
        <header>
          <h1 className="title">PDF Editor</h1>
          <p className="subtitle">Reorder or remove pages from your document.</p>
        </header>
        <PdfEditor 
          file={mergedBlob} 
          pageMetadata={pageMetadata}
          onSave={handleEditorSave} 
          onCancel={() => setShowEditor(false)} 
        />
      </div>
    );
  }

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.8 }}
      className="glass-card"
    >
      <header style={{ position: 'relative' }}>
        <div className="backend-toggle" style={{ position: 'absolute', top: '-1rem', right: '0', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem' }}>
          <Server size={14} color={backendType === 'java' ? 'var(--secondary)' : 'var(--primary)'} />
          <span style={{ color: 'var(--text-muted)' }}>Backend:</span>
          <div 
            onClick={() => setBackendType(prev => prev === 'node' ? 'java' : 'node')}
            style={{
              width: '40px', height: '20px', borderRadius: '10px', background: 'rgba(255,255,255,0.1)', 
              position: 'relative', cursor: 'pointer', border: '1px solid rgba(255,255,255,0.2)'
            }}
          >
            <div style={{
              width: '16px', height: '16px', borderRadius: '50%', 
              background: backendType === 'java' ? 'var(--secondary)' : 'var(--primary)',
              position: 'absolute', top: '1px', left: backendType === 'java' ? '21px' : '1px',
              transition: 'all 0.3s ease'
            }} />
          </div>
          <span style={{ color: backendType === 'java' ? 'var(--secondary)' : 'var(--primary)', fontWeight: '600' }}>
            {backendType.toUpperCase()}
          </span>
        </div>
        <h1 className="title">PDF Streamline</h1>
        <p className="subtitle">Merge multiple PDFs instantly from a CSV data source.</p>
      </header>

      <main>
        {!mergedBlob && (
          <div className="mode-toggle" style={{ display: 'flex', justifyContent: 'center', marginBottom: '2rem', gap: '1rem' }}>
            <button 
              className={mergeMode === 'csv' ? 'btn-merge' : 'btn-secondary'} 
              onClick={() => setMergeMode('csv')}
              style={{ minWidth: '140px' }}
            >
              CSV URLs
            </button>
            <button 
              className={mergeMode === 'folder' ? 'btn-merge' : 'btn-secondary'} 
              onClick={() => setMergeMode('folder')}
              style={{ minWidth: '140px' }}
            >
              Local Folder
            </button>
          </div>
        )}

        {mergeMode === 'csv' ? (
          !file ? (
            <div 
              className="upload-zone"
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current.click()}
            >
              <input 
                type="file" 
                ref={fileInputRef} 
                onChange={handleFileChange} 
                accept=".csv" 
                style={{ display: 'none' }}
              />
              <FileUp size={48} className="upload-icon" />
              <p className="upload-text">Drop your CSV here</p>
              <p className="upload-subtext">Click to browse (must contain PDF links)</p>
            </div>
          ) : (
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className="file-info"
            >
              <FileText size={20} className="success-msg" />
              <span className="file-name">{file.name}</span>
              {!loading && !mergedBlob && (
                <X 
                  size={18} 
                  className="remove-file" 
                  onClick={() => setFile(null)} 
                />
              )}
            </motion.div>
          )
        ) : (
          !mergedBlob && (
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className="folder-input-zone" 
              style={{ 
                display: 'flex', flexDirection: 'column', alignItems: 'center', 
                padding: '3rem 2rem', border: '2px dashed rgba(255, 255, 255, 0.2)', 
                borderRadius: '1rem', background: 'rgba(255, 255, 255, 0.05)',
                marginBottom: '2rem'
              }}
            >
              <FileText size={48} className="upload-icon" style={{ marginBottom: '1rem' }} />
              <p className="upload-text">Enter Local Folder Path</p>
              <p className="upload-subtext" style={{ marginBottom: '1.5rem' }}>Merge all PDFs within a local directory</p>
              <input 
                type="text" 
                placeholder="e.g., C:\Users\Documents\PDFs"
                value={folderPath}
                onChange={(e) => { setFolderPath(e.target.value); setStatus({ type: '', message: '' }); }}
                style={{
                  width: '90%',
                  padding: '1rem',
                  borderRadius: '0.5rem',
                  border: '1px solid rgba(255, 255, 255, 0.3)',
                  background: 'rgba(0, 0, 0, 0.3)',
                  color: 'white',
                  fontSize: '1rem',
                  outline: 'none'
                }}
              />
            </motion.div>
          )
        )}

        <AnimatePresence>
          {loading && (
            <motion.div 
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="progress-container"
            >
              <div className="progress-label">
                <span>Processing...</span>
                <span>{progress}%</span>
              </div>
              <div className="progress-bar">
                <div 
                  className="progress-fill" 
                  style={{ width: `${progress}%` }}
                ></div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {status.message && (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className={`status-message ${status.type === 'error' ? 'error-msg' : status.type === 'success' ? 'success-msg' : ''}`}
            >
              {status.type === 'error' && <AlertCircle size={16} />}
              {status.type === 'success' && <CheckCircle2 size={16} />}
              {status.type === 'info' && <RefreshCw size={16} className="spin" />}
              {status.message}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="action-group" style={{ display: 'flex', gap: '1rem', justifyContent: 'center' }}>
          {!mergedBlob ? (
            <button 
              className="btn-merge"
              disabled={(mergeMode === 'csv' ? !file : !folderPath.trim()) || loading}
              onClick={handleMerge}
            >
              {loading ? (
                <>
                  <RefreshCw size={20} className="spin" />
                  Merging PDFs...
                </>
              ) : (
                <>
                  <Download size={20} />
                  Merge & Download
                </>
              )}
            </button>
          ) : (
            <>
              <button className="btn-merge" onClick={() => setShowEditor(true)}>
                <Edit3 size={20} /> Open in Editor
              </button>
              <button className="btn-secondary" onClick={() => {setFile(null); setMergedBlob(null); setStatus({type:'', message:''});}}>
                <FileUp size={20} /> Merge Another
              </button>
            </>
          )}
        </div>
      </main>

      <footer style={{ marginTop: '2rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
        Supports CSV files with columns like 'pdf_link', 'url', or 'pdf'.
      </footer>
    </motion.div>
  );
};

export default App;
