const express = require('express');
const cors = require('cors');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const { parseCsvUrls, downloadPdf, downloadPdfs, mergePdfs } = require('./utils/pdfProcessor');
const { editPdf } = require('./utils/pdfEditor');
const { PDFDocument } = require('pdf-lib');
const axios = require('axios');

const app = express();
const port = process.env.PORT || 5000;

// Ensure uploads directory exists
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
}

app.use(cors());
app.use(express.json());

// Configure multer for memory storage
const storage = multer.memoryStorage();
const upload = multer({ storage: storage });

// Proxy endpoint to bypass CORS for client-side merging
app.get('/fetch-pdf', async (req, res) => {
    try {
        const { url } = req.query;
        if (!url) return res.status(400).send('URL is required');

        console.log(`[Proxy] Fetching: ${url}`);
        const response = await axios.get(url, {
            responseType: 'arraybuffer',
            timeout: 30000,
            headers: { 'User-Agent': 'Mozilla/5.0 (Node.js PDF Proxy)' }
        });

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Access-Control-Allow-Origin', '*'); 
        res.send(Buffer.from(response.data));
    } catch (error) {
        console.error(`[Proxy] Error: ${error.message}`);
        res.status(500).send('Failed to fetch PDF via proxy');
    }
});

app.post('/merge', upload.single('csvFile'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No CSV file uploaded' });
        }

        console.log('Parsing CSV...');
        const urls = await parseCsvUrls(req.file.buffer);
        
        if (urls.length === 0) {
            return res.status(400).json({ error: 'No PDF URLs found in CSV' });
        }

        console.log(`Found ${urls.length} URLs. Downloading PDFs...`);
        const pdfBuffers = await downloadPdfs(urls, 6);
        
        const validBuffers = pdfBuffers.filter(b => b !== null);
        if (validBuffers.length === 0) {
            return res.status(400).json({ error: 'Failed to download any PDFs from the provided URLs' });
        }

        console.log(`Successfully downloaded ${validBuffers.length} PDFs. Merging...`);
        const mergedPdfBuffer = await mergePdfs(validBuffers);

        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const fileName = `merged_${timestamp}.pdf`;

        console.log('Merge complete. Sending file...');
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename=${fileName}`);
        res.send(mergedPdfBuffer);

    } catch (error) {
        console.error('Error during merge process:', error);
        res.status(500).json({ error: 'Internal server error during PDF merging' });
    }
});

app.post('/merge-folder', async (req, res) => {
    try {
        let { folderPath } = req.body;
        if (!folderPath) {
            return res.status(400).json({ error: 'Folder path not provided' });
        }

        // Clean up folder path just in case user pasted it with surrounding quotes
        folderPath = folderPath.trim();
        if (folderPath.startsWith('"') && folderPath.endsWith('"')) {
            folderPath = folderPath.slice(1, -1);
        }
        if (folderPath.startsWith("'") && folderPath.endsWith("'")) {
            folderPath = folderPath.slice(1, -1);
        }

        if (!fs.existsSync(folderPath) || !fs.statSync(folderPath).isDirectory()) {
            return res.status(400).json({ error: `Invalid folder path: ${folderPath}. Ensure it exists and is a directory.` });
        }

        console.log(`Reading PDFs from folder recursively: ${folderPath}`);
        
        let pdfFiles = [];
        const scanDirectory = (dir) => {
            const items = fs.readdirSync(dir);
            for (const item of items) {
                const fullPath = path.join(dir, item);
                if (fs.statSync(fullPath).isDirectory()) {
                    scanDirectory(fullPath);
                } else if (fullPath.toLowerCase().endsWith('.pdf')) {
                    pdfFiles.push(fullPath);
                }
            }
        };

        scanDirectory(folderPath);

        if (pdfFiles.length === 0) {
            return res.status(400).json({ error: `No PDF files found in ${folderPath} or any of its subfolders.` });
        }

        // Sort full file paths alphabetically to ensure consistent merge order
        pdfFiles.sort();

        console.log(`Successfully found ${pdfFiles.length} PDFs. Merging in batches...`);
        
        // Process in batches of 10 to avoid memory overflow but maintain some speed
        const BATCH_SIZE = 10;
        const mergedPdf = await PDFDocument.create();

        for (let i = 0; i < pdfFiles.length; i += BATCH_SIZE) {
            const batch = pdfFiles.slice(i, i + BATCH_SIZE);
            const batchBuffers = batch.map(filePath => fs.readFileSync(filePath));
            
            for (const buffer of batchBuffers) {
                try {
                    const pdf = await PDFDocument.load(buffer, { updateMetadata: false });
                    const copiedPages = await mergedPdf.copyPages(pdf, pdf.getPageIndices());
                    copiedPages.forEach(page => mergedPdf.addPage(page));
                } catch (error) {
                    console.error(`Error merging PDF ${batch[batchBuffers.indexOf(buffer)]}:`, error.message);
                }
            }
            console.log(`Merged batch ${Math.floor(i / BATCH_SIZE) + 1} of ${Math.ceil(pdfFiles.length / BATCH_SIZE)}`);
        }

        const mergedPdfBuffer = Buffer.from(await mergedPdf.save({ useObjectStreams: true, compress: true }));

        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const fileName = `merged_folder_${timestamp}.pdf`;

        console.log('Merge complete. Sending file...');
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename=${fileName}`);
        res.send(mergedPdfBuffer);

    } catch (error) {
        console.error('Error during folder merge process:', error);
        res.status(500).json({ error: 'Internal server error during folder merging' });
    }
});

app.post('/edit', upload.single('pdfFile'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No PDF file uploaded' });
        }

        const { pageLayout } = req.body;
        if (!pageLayout) {
            return res.status(400).json({ error: 'Page layout not provided' });
        }

        const layout = JSON.parse(pageLayout);
        console.log('Editing PDF with layout:', layout);

        const editedPdfBuffer = await editPdf(req.file.buffer, layout);

        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const fileName = `edited_${timestamp}.pdf`;

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename=${fileName}`);
        res.send(editedPdfBuffer);

    } catch (error) {
        console.error('Error during PDF editing:', error);
        res.status(500).json({ error: 'Internal server error during PDF editing' });
    }
});

app.listen(port, "0.0.0.0", () => {
    console.log(`Backend server running on port ${port}`);
});
