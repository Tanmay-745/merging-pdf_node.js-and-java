package com.example.pdfservice.controller;

import com.example.pdfservice.model.ErrorResponse;
import com.example.pdfservice.model.FolderMergeRequest;
import com.example.pdfservice.service.PdfService;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.multipart.MultipartFile;



import java.io.IOException;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.stream.Collectors;

@RestController
@CrossOrigin(origins = "*")
public class PdfController {

    @Autowired
    private PdfService pdfService;

    @Autowired
    private ObjectMapper objectMapper;

    @GetMapping("/fetch-pdf")
    public ResponseEntity<?> fetchPdf(@RequestParam("url") String url) {
        try {
            System.out.println("[Proxy] Fetching: " + url);
            byte[] pdfBytes = pdfService.downloadPdf(url);
            
            if (pdfBytes == null) {
                return ResponseEntity.status(500).body("Failed to fetch PDF via proxy");
            }

            return ResponseEntity.ok()
                    .contentType(MediaType.APPLICATION_PDF)
                    .body(pdfBytes);
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.internalServerError().body("Proxy error: " + e.getMessage());
        }
    }

    @PostMapping("/merge")
    public ResponseEntity<?> mergeFromCsv(@RequestParam("csvFile") MultipartFile csvFile) {
        try {
            System.out.println("[API] POST /merge - Received CSV: " + csvFile.getOriginalFilename());
            if (csvFile.isEmpty()) {
                return ResponseEntity.badRequest().build();
            }

            System.out.println("Parsing CSV...");
            List<String> urls = pdfService.parseCsvUrls(csvFile.getBytes());
            
            if (urls.isEmpty()) {
                return ResponseEntity.badRequest().build();
            }

            System.out.println("Found " + urls.size() + " URLs. Downloading PDFs in parallel...");
            List<byte[]> pdfBuffers = urls.parallelStream()
                    .map(url -> {
                        try {
                            return pdfService.downloadPdf(url);
                        } catch (Exception e) {
                            System.err.println("Error downloading from " + url + ": " + e.getMessage());
                            return null;
                        }
                    })
                    .filter(Objects::nonNull)
                    .collect(Collectors.toList());

            if (pdfBuffers.isEmpty()) {
                return ResponseEntity.badRequest().body("Failed to download any PDFs from the provided URLs".getBytes());
            }

            System.out.println("Successfully downloaded " + pdfBuffers.size() + " PDFs. Merging...");
            String filename = "merged_" + getTimestamp() + ".pdf";
            byte[] mergedPdf = pdfService.mergePdfs(pdfBuffers, filename);

            return createPdfResponse(mergedPdf, filename);

        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.internalServerError().build();
        }
    }

    @PostMapping("/merge-folder")
    public ResponseEntity<?> mergeFromFolder(@RequestBody FolderMergeRequest request) {
        try {
            if (request.getFolderPath() == null || request.getFolderPath().isEmpty()) {
                return ResponseEntity.badRequest().build();
            }

            System.out.println("Reading PDFs from folder: " + request.getFolderPath());
            String filename = "merged_folder_" + getTimestamp() + ".pdf";
            byte[] mergedPdf = pdfService.mergeFolder(request.getFolderPath(), filename);

            return createPdfResponse(mergedPdf, filename);

        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.internalServerError().build();
        }
    }

    @PostMapping("/edit")
    public ResponseEntity<?> editPdf(
            @RequestParam("pdfFile") MultipartFile pdfFile,
            @RequestParam("pageLayout") String pageLayoutJson,
            @RequestParam(value = "overlays", required = false) String overlaysJson) {
        try {
            if (pdfFile.isEmpty()) {
                return ResponseEntity.badRequest().build();
            }

            List<Integer> layout = objectMapper.readValue(pageLayoutJson, new TypeReference<List<Integer>>() {});
            System.out.println("Editing PDF with layout: " + layout);
            System.out.println("Overlays: " + overlaysJson);

            String filename = "edited_" + getTimestamp() + ".pdf";
            byte[] editedPdf = pdfService.editPdf(pdfFile.getBytes(), layout, overlaysJson, filename);

            return createPdfResponse(editedPdf, filename);

        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.internalServerError().build();
        }
    }

    private ResponseEntity<byte[]> createPdfResponse(byte[] pdfBytes, String filename) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_PDF);
        headers.setContentDispositionFormData("attachment", filename);
        headers.setCacheControl("must-revalidate, post-check=0, pre-check=0");
        
        return ResponseEntity.ok()
                .headers(headers)
                .body(pdfBytes);
    }

    private String getTimestamp() {
        return LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd-HH-mm-ss"));
    }
}
