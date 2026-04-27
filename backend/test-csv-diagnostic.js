const fs = require('fs');
const csv = require('csv-parser');
const stream = require('stream');
const axios = require('axios');

async function diagnoseCsvFile(csvFilePath) {
    console.log('\n' + '='.repeat(60));
    console.log('CSV DIAGNOSTIC TOOL');
    console.log('='.repeat(60) + '\n');
    console.log('Checking file: ' + csvFilePath + '\n');
    
    if (!fs.existsSync(csvFilePath)) {
        console.error('ERROR: File not found: ' + csvFilePath);
        return;
    }

    const stats = fs.statSync(csvFilePath);
    console.log('File size: ' + stats.size + ' bytes');
    
    const fileContent = fs.readFileSync(csvFilePath, 'utf8');
    const lines = fileContent.split('\n');
    console.log('Total lines: ' + lines.length);
    console.log('\nFirst 3 lines (raw):');
    lines.slice(0, 3).forEach((line, idx) => {
        console.log('  Line ' + idx + ': ' + JSON.stringify(line));
    });

    const urls = [];
    const rows = [];
    const buffer = Buffer.from(fileContent);
    
    return new Promise((resolve) => {
        const bufferStream = new stream.PassThrough();
        bufferStream.end(buffer);

        bufferStream
            .pipe(csv())
            .on('data', (row) => {
                rows.push(row);
                console.log('\nRow ' + rows.length + ':');
                console.log('  Data: ' + JSON.stringify(row));
                
                const urlKey = Object.keys(row).find(key => 
                    key.toLowerCase().includes('url') || 
                    key.toLowerCase().includes('link') || 
                    key.toLowerCase().includes('pdf')
                );
                
                if (urlKey) {
                    const url = row[urlKey] ? row[urlKey].trim() : '';
                    console.log('  URL column found: "' + urlKey + '"');
                    console.log('  URL value: ' + (url ? '"' + url + '"' : '(EMPTY)'));
                    
                    if (url) {
                        urls.push(url);
                    } else {
                        console.log('  WARNING: URL is empty!');
                    }
                } else {
                    console.log('  WARNING: No URL column found');
                    console.log('  Available columns: ' + Object.keys(row).join(', '));
                }
            })
            .on('end', async () => {
                console.log('\n' + '='.repeat(60));
                console.log('SUMMARY');
                console.log('='.repeat(60));
                console.log('Total rows parsed: ' + rows.length);
                console.log('Valid URLs found: ' + urls.length);
                console.log('Empty URLs skipped: ' + (rows.length - urls.length));
                
                if (urls.length === 0) {
                    console.log('\nERROR: No valid URLs found in CSV!');
                    console.log('Possible causes:');
                    console.log('  1. Column header is not "pdf_link", "url", or "link"');
                    console.log('  2. All URL cells are empty');
                    resolve();
                    return;
                }

                console.log('\nTesting URL accessibility (first 3 URLs)...\n');
                
                let accessibleCount = 0;
                for (let i = 0; i < Math.min(urls.length, 3); i++) {
                    const url = urls[i];
                    console.log('URL ' + (i + 1) + ': ' + url);
                    try {
                        const headResponse = await axios.head(url, { timeout: 5000 });
                        console.log('  Status: ' + headResponse.status + ' OK');
                        accessibleCount++;
                    } catch (error) {
                        console.log('  Status: FAILED');
                        console.log('  Error: ' + error.message);
                        if (error.response) {
                            console.log('  HTTP Status: ' + error.response.status);
                        }
                    }
                }

                console.log('\nAccessibility: ' + accessibleCount + '/' + Math.min(urls.length, 3) + ' URLs reachable');
                
                if (accessibleCount === 0) {
                    console.log('\nWARNING: URLs appear to be inaccessible!');
                    console.log('Possible causes:');
                    console.log('  1. Invalid or corrupted URLs');
                    console.log('  2. URLs require authentication');
                    console.log('  3. Network connectivity issue');
                    console.log('  4. Server is blocking requests');
                }
                
                console.log('\n' + '='.repeat(60) + '\n');
                resolve();
            })
            .on('error', (err) => {
                console.error('\nCSV Parsing Error: ' + err.message);
                resolve();
            });
    });
}

const csvPath = process.argv[2] || 'c:\\Users\\RentoBees\\Downloads\\Legal_Notices_Export (4).csv';
diagnoseCsvFile(csvPath);
