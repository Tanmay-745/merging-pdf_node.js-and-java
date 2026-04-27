const axios = require('axios');
const fs = require('fs');
const FormData = require('form-data');

(async () => {
  try {
    console.log('Starting merge test...');
    const formData = new FormData();
    formData.append('csvFile', fs.createReadStream('c:/Users/RentoBees/Downloads/Legal_Notices_Export (4).csv'));

    console.log('Sending request to backend on port 5000...');
    const start = Date.now();
    const response = await axios.post('http://localhost:5000/merge', formData, {
      headers: formData.getHeaders(),
      responseType: 'arraybuffer',
      timeout: 180000,
      maxContentLength: Infinity,
      maxBodyLength: Infinity
    });

    const elapsed = ((Date.now() - start) / 1000).toFixed(1);
    const sizeKb = (response.data.length / 1024).toFixed(2);
    console.log('SUCCESS! Merged PDF: ' + sizeKb + 'KB (took ' + elapsed + 's)');
    process.exit(0);
  } catch (error) {
    console.error('ERROR: ' + error.message);
    if (error.response) {
      console.error('Status: ' + error.response.status);
    }
    process.exit(1);
  }
})();
