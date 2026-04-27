const { PDFDocument } = require('pdf-lib');
const axios = require('axios');
const csv = require('csv-parser');
const stream = require('stream');

const promisePool = async (items, worker, concurrency = 5) => {
    const results = [];
    const executing = new Set();

    for (const item of items) {
        const p = Promise.resolve().then(() => worker(item));
        results.push(p);
        executing.add(p);

        const clean = () => executing.delete(p);
        p.then(clean).catch(clean);

        if (executing.size >= concurrency) {
            await Promise.race(executing);
        }
    }

    return Promise.all(results);
};

/**
 * Parses CSV buffer and returns an array of URLs from a specific column.
 * Assumes the CSV has a header with something like 'pdf_link' or 'url'.
 * @param {Buffer} buffer 
 * @returns {Promise<string[]>}
 */
const parseCsvUrls = (buffer) => {
    return new Promise((resolve, reject) => {
        const urls = [];
        const bufferStream = new stream.PassThrough();
        bufferStream.end(buffer);

        bufferStream
            .pipe(csv())
            .on('data', (row) => {
                const urlKey = Object.keys(row).find(key => 
                    key.toLowerCase().includes('url') || 
                    key.toLowerCase().includes('link') || 
                    key.toLowerCase().includes('pdf')
                );
                if (urlKey && row[urlKey]) {
                    urls.push(row[urlKey].trim());
                }
            })
            .on('end', () => {
                resolve(urls);
            })
            .on('error', (err) => {
                reject(err);
            });
    });
};

/**
 * Downloads a PDF from a URL and returns its buffer.
 * @param {string} url 
 * @returns {Promise<Buffer>}
 */
const downloadPdf = async (url) => {
    try {
        console.log(`[Download] Starting: ${url}`);
        const response = await axios.get(url, {
            responseType: 'arraybuffer',
            maxContentLength: Infinity,
            maxBodyLength: Infinity,
            timeout: 30000, // Increased timeout to 30s
            headers: {
                'User-Agent': 'Mozilla/5.0 (Node.js PDF Merger)'
            }
        });
        console.log(`[Download] Success: ${url} (${response.data.length} bytes)`);
        return Buffer.from(response.data);
    } catch (error) {
        console.error(`[Download] Failed: ${url} - ${error.message}`);
        return null; // Skip failed downloads
    }
};

const downloadPdfs = async (urls, concurrency = 5) => {
    return promisePool(urls, downloadPdf, concurrency);
};

/**
 * Merges multiple PDF buffers into one.
 * @param {Buffer[]} buffers 
 * @returns {Promise<Buffer>}
 */
const mergePdfs = async (buffers) => {
    const mergedPdf = await PDFDocument.create();
    const pdfBuffers = buffers.filter(Boolean);

    console.log(`Merging ${pdfBuffers.length} PDFs sequentially to save memory...`);
    
    for (const buffer of pdfBuffers) {
        try {
            // Load and copy pages one by one instead of loading all at once
            const pdf = await PDFDocument.load(buffer, { updateMetadata: false });
            const copiedPages = await mergedPdf.copyPages(pdf, pdf.getPageIndices());
            copiedPages.forEach(page => mergedPdf.addPage(page));
            // In Node.js, pdf-lib docs don't have a 'close' method, 
            // but we ensure we trigger GC by not keeping references in an array.
        } catch (error) {
            console.error('Error merging a PDF buffer:', error.message);
        }
    }

    const pdfBytes = await mergedPdf.save({
        useObjectStreams: true,
        compress: true
    });
    return Buffer.from(pdfBytes);
};

module.exports = {
    parseCsvUrls,
    downloadPdf,
    downloadPdfs,
    mergePdfs
};
