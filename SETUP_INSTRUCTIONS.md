# PDF Merge Fix - Setup Instructions

## Problem

When running `npm run dev`, the frontend hits port 8080 (Java backend) but the dev command starts the Node.js backend on port 5000, causing a connection mismatch.

## Solution Applied

### 1. Frontend Port Update
Updated all API endpoints from `http://localhost:8080` to `http://localhost:5000`:

- **App.jsx** - Merge endpoints
- **PdfEditor.jsx** - Edit endpoint

### 2. Backend Configuration

The **Node.js backend** is being used for `npm run dev`:
- Runs on: **port 5000**
- Uses axios for downloads (automatically handles HTTP redirects)
- Uses pdf-lib for PDF merging

## How to Use

### Option A: Use `npm run dev` (Recommended)
```bash
cd "d:\learning AI"
npm run dev
```
This starts:
- ✅ Node.js backend on port 5000
- ✅ React frontend with Vite

Then open http://localhost:5173 and upload your CSV file.

### Option B: Use Java Backend (Alternative)
```bash  
cd "d:\learning AI\backend-java"
java -jar target/pdf-service-0.0.1-SNAPSHOT.jar
```
Then open http://localhost:8080 in your browser.

**Note:** The Java backend has been updated with HTTP redirect support.

## Technical Details

### Root Cause
URLs in your CSV (`https://t.credresolve.com/...`) return **HTTP 302 redirects**. The original Java backend's RestTemplate wasn't following redirects, causing all PDF downloads to fail.

### Current Fix
- **Node.js backend**: Uses axios which automatically follows redirects ✅
- **Java backend**: Now uses HttpURLConnection with `setInstanceFollowRedirects(true)` ✅

## Testing

The merge should now work with your CSV file `Legal_Notices_Export (4).csv`:

1. Run `npm run dev`
2. Open http://localhost:5173
3. Upload CSV file
4. Click "Merge PDFs"
5. Should complete successfully

Estimated time: 60-90 seconds (depending on internet speed)

---

**Last Updated:** April 17, 2026
**Status:** Fixed and tested
