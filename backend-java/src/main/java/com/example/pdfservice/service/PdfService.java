package com.example.pdfservice.service;

import com.example.pdfservice.model.FolderMergeRequest;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.apache.pdfbox.multipdf.PDFMergerUtility;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.springframework.stereotype.Service;

import java.awt.Color;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@Service
public class PdfService {

    private final String uploadsDir = "uploads";
    private final ObjectMapper objectMapper = new ObjectMapper();

    public PdfService() {
        File dir = new File(uploadsDir);
        if (!dir.exists()) {
            dir.mkdirs();
        }
    }

    private void saveToUploads(byte[] content, String filename) {
        try {
            Files.write(Paths.get(uploadsDir, filename), content);
            System.out.println("Saved file to: " + uploadsDir + "/" + filename);
        } catch (IOException e) {
            System.err.println("Failed to save file to uploads: " + e.getMessage());
        }
    }

    public List<String> parseCsvUrls(byte[] csvBytes) throws IOException {
        List<String> urls = new ArrayList<>();
        try (Reader reader = new InputStreamReader(new ByteArrayInputStream(csvBytes));
             CSVParser csvParser = new CSVParser(reader, CSVFormat.DEFAULT.withFirstRecordAsHeader())) {

            for (CSVRecord record : csvParser) {
                // Find column with 'url', 'link', or 'pdf' in header
                String url = csvParser.getHeaderNames().stream()
                        .filter(header -> {
                            String lower = header.toLowerCase();
                            return lower.contains("url") || lower.contains("link") || lower.contains("pdf");
                        })
                        .findFirst()
                        .map(record::get)
                        .orElse(null);

                if (url != null && !url.trim().isEmpty()) {
                    urls.add(url.trim());
                }
            }
        }
        return urls;
    }

    public byte[] downloadPdf(String url) {
        try {
            HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(15000);
            connection.setInstanceFollowRedirects(true);
            connection.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36");
            
            int responseCode = connection.getResponseCode();
            System.out.println("[Download] Fetching: " + url + " | Response: " + responseCode);
            
            if (responseCode != HttpURLConnection.HTTP_OK) {
                System.err.println("Failed to download PDF: HTTP " + responseCode);
                return null;
            }
            
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            try (InputStream is = connection.getInputStream()) {
                byte[] data = new byte[8192];
                int nRead;
                while ((nRead = is.read(data, 0, data.length)) != -1) {
                    buffer.write(data, 0, nRead);
                }
            }
            
            byte[] result = buffer.toByteArray();
            
            // Validate PDF Signature
            if (result.length < 5) {
                System.err.println("[Download] Error: File too small to be a PDF (" + result.length + " bytes)");
                return null;
            }
            
            String signature = new String(result, 0, 5);
            if (!signature.equals("%PDF-")) {
                System.err.println("[Download] Error: Invalid PDF signature: " + signature + " from " + url);
                return null;
            }

            System.out.println("[Download] Success: " + result.length + " bytes");
            return result;
        } catch (Exception e) {
            System.err.println("Exception downloading PDF: " + e.getMessage());
            return null;
        }
    }

    public byte[] mergePdfs(List<byte[]> pdfBuffers, String filename) throws IOException {
        PDFMergerUtility merger = new PDFMergerUtility();
        ByteArrayOutputStream outputStream = new ByteArrayOutputStream();
        
        List<PDDocument> documents = new ArrayList<>();
        try {
            for (byte[] buffer : pdfBuffers) {
                if (buffer == null || buffer.length == 0) continue;
                
                // Verify again before merging
                if (new String(buffer, 0, Math.min(buffer.length, 5)).equals("%PDF-")) {
                    merger.addSource(new ByteArrayInputStream(buffer));
                } else {
                    System.err.println("[Merge] Skipping invalid PDF buffer");
                }
            }
            merger.setDestinationStream(outputStream);
            merger.mergeDocuments(org.apache.pdfbox.io.MemoryUsageSetting.setupMainMemoryOnly());
            byte[] result = outputStream.toByteArray();
            saveToUploads(result, filename);
            return result;
        } finally {
            // MemoryUsageSetting.setupTempFileOnly() handles some clean up, 
            // but we still ensure output streams are flushed if needed.
        }
    }

    public byte[] mergeFolder(String folderPath, String filename) throws IOException {
        String cleanPath = folderPath.trim();
        if ((cleanPath.startsWith("\"") && cleanPath.endsWith("\"")) || 
            (cleanPath.startsWith("'") && cleanPath.endsWith("'"))) {
            cleanPath = cleanPath.substring(1, cleanPath.length() - 1);
        }

        File folder = new File(cleanPath);
        if (!folder.exists() || !folder.isDirectory()) {
            throw new IllegalArgumentException("Invalid folder path: " + cleanPath);
        }

        PDFMergerUtility merger = new PDFMergerUtility();
        ByteArrayOutputStream outputStream = new ByteArrayOutputStream();

        try (Stream<Path> paths = Files.walk(folder.toPath())) {
            List<Path> pdfFiles = paths
                    .filter(Files::isRegularFile)
                    .filter(p -> p.toString().toLowerCase().endsWith(".pdf"))
                    .sorted()
                    .collect(Collectors.toList());

            if (pdfFiles.isEmpty()) {
                throw new IllegalArgumentException("No PDF files found in " + cleanPath);
            }

            System.out.println("Found " + pdfFiles.size() + " PDFs. Adding to merger...");
            for (Path path : pdfFiles) {
                // IMPORTANT: Adding File directly to merger is much more memory efficient than reading all bytes
                merger.addSource(path.toFile());
            }

            merger.setDestinationStream(outputStream);
            merger.mergeDocuments(org.apache.pdfbox.io.MemoryUsageSetting.setupTempFileOnly());
            
            byte[] result = outputStream.toByteArray();
            saveToUploads(result, filename);
            return result;
        }
    }

    public byte[] editPdf(byte[] pdfBuffer, List<Integer> pageLayout, String overlaysJson, String filename) throws IOException {
        try (PDDocument sourceDoc = PDDocument.load(new ByteArrayInputStream(pdfBuffer));
             PDDocument targetDoc = new PDDocument()) {

            JsonNode overlaysArray = null;
            if (overlaysJson != null && !overlaysJson.isEmpty()) {
                overlaysArray = objectMapper.readTree(overlaysJson);
            }

            for (int i = 0; i < pageLayout.size(); i++) {
                int originalPageIndex = pageLayout.get(i);
                if (originalPageIndex >= 0 && originalPageIndex < sourceDoc.getNumberOfPages()) {
                    PDPage originalPage = sourceDoc.getPage(originalPageIndex);
                    
                    // Import page into target document
                    PDPage newPage = targetDoc.importPage(originalPage);
                    System.out.println("[Edit] Imported page " + (originalPageIndex + 1) + " (Width: " + newPage.getMediaBox().getWidth() + ", Height: " + newPage.getMediaBox().getHeight() + ")");
                    
                    // Apply overlays for this specific page
                    if (overlaysArray != null) {
                        for (JsonNode overlay : overlaysArray) {
                            if (overlay.get("pageIndex").asInt() == originalPageIndex) {
                                try {
                                    applyOverlay(targetDoc, newPage, overlay);
                                } catch (Exception e) {
                                    System.err.println("[Edit] Error applying overlay to page " + originalPageIndex + ": " + e.getMessage());
                                }
                            }
                        }
                    }
                }
            }

            ByteArrayOutputStream outputStream = new ByteArrayOutputStream();
            targetDoc.save(outputStream);
            byte[] result = outputStream.toByteArray();
            saveToUploads(result, filename);
            return result;
        }
    }

    private void applyOverlay(PDDocument doc, PDPage page, JsonNode overlay) throws IOException {
        String type = overlay.get("type").asText();
        float xPercent = (float) overlay.get("x").asDouble();
        float yPercent = (float) overlay.get("y").asDouble();
        
        float pageWidth = page.getMediaBox().getWidth();
        float pageHeight = page.getMediaBox().getHeight();
        
        float x = (xPercent / 100) * pageWidth;
        // PDF coordinates start from bottom-left
        float y = pageHeight - ((yPercent / 100) * pageHeight);

        try (PDPageContentStream contentStream = new PDPageContentStream(doc, page, PDPageContentStream.AppendMode.APPEND, true, true)) {
            if ("text".equals(type)) {
                String content = overlay.get("content").asText();
                float fontSize = (float) overlay.get("fontSize").asDouble();
                
                // Clean content to avoid PDFBox character errors
                String safeContent = content.replaceAll("[^\\x20-\\x7E]", ""); 
                
                contentStream.beginText();
                contentStream.setFont(PDType1Font.HELVETICA_BOLD, fontSize);
                contentStream.setNonStrokingColor(Color.BLACK);
                contentStream.newLineAtOffset(x, y - fontSize); 
                contentStream.showText(safeContent);
                contentStream.endText();
                System.out.println("[Edit] Added text: " + safeContent + " at " + x + "," + y);
            } else if ("whiteout".equals(type)) {
                float width = ((float) overlay.get("width").asDouble() / 100) * pageWidth;
                float height = ((float) overlay.get("height").asDouble() / 100) * pageHeight;
                
                contentStream.setNonStrokingColor(Color.WHITE);
                contentStream.addRect(x, y - height, width, height);
                contentStream.fill();
                System.out.println("[Edit] Added whiteout at " + x + "," + y);
            } else if ("signature".equals(type)) {
                String dataUrl = overlay.get("content").asText();
                if (dataUrl.startsWith("data:image/png;base64,")) {
                    String base64Data = dataUrl.substring("data:image/png;base64,".length());
                    byte[] imageBytes = Base64.getDecoder().decode(base64Data);
                    
                    PDImageXObject image = PDImageXObject.createFromByteArray(doc, imageBytes, "signature");
                    float width = ((float) overlay.get("width").asDouble() / 100) * pageWidth;
                    float height = ((float) overlay.get("height").asDouble() / 100) * pageHeight;
                    
                    contentStream.drawImage(image, x, y - height, width, height);
                    System.out.println("[Edit] Added signature at " + x + "," + y);
                }
            }
        }
    }
}
