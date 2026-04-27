// test-folder.js
const fs = require('fs');
const path = require('path');
const { mergePdfs } = require('./backend/utils/pdfProcessor'); // Need to ensure path is correct

async function testMerge() {
    try {
        const folderPath = process.argv[2] || path.join(__dirname, 'backend', 'uploads');
        console.log(`Checking folder: ${folderPath}`);
        
        if (!fs.existsSync(folderPath)) {
            console.log("Folder does not exist.");
            return;
        }

        const files = fs.readdirSync(folderPath);
        const pdfFiles = files.filter(file => file.toLowerCase().endsWith('.pdf'));
        console.log(`Found PDFs:`, pdfFiles);

        if (pdfFiles.length === 0) {
            console.log("No PDFs found.");
            return;
        }

        const pdfBuffers = pdfFiles.map(f => fs.readFileSync(path.join(folderPath, f)));
        console.log("Read buffers. Merging...");
        
        const merged = await mergePdfs(pdfBuffers);
        fs.writeFileSync(path.join(__dirname, 'test_merged_output.pdf'), merged);
        console.log("Merged output saved successfully.");

    } catch (e) {
        console.error("Error:", e);
    }
}

testMerge();
