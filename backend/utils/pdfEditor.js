const { PDFDocument } = require('pdf-lib');

/**
 * Reorders and deletes pages in a PDF based on the provided page layout.
 * @param {Buffer} pdfBuffer 
 * @param {number[]} pageLayout - Array of original page indices to keep, in the new order.
 * @returns {Promise<Buffer>}
 */
const editPdf = async (pdfBuffer, pageLayout) => {
    const pdfDoc = await PDFDocument.load(pdfBuffer);
    const editedPdf = await PDFDocument.create();

    const copiedPages = await editedPdf.copyPages(pdfDoc, pageLayout);
    copiedPages.forEach((page) => editedPdf.addPage(page));

    const pdfBytes = await editedPdf.save();
    return Buffer.from(pdfBytes);
};

module.exports = {
    editPdf
};
