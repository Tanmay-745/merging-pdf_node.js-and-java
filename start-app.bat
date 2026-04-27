@echo off
echo Starting PDF Streamline Application...

:: Start Java Backend (on port 5000)
cd backend-java
echo Starting Java Backend...
start cmd /k "..\apache-maven-3.9.6\bin\mvn.cmd clean spring-boot:run"

:: Wait for a few seconds for backend to initialize
timeout /t 10

:: Start Frontend
cd ..\frontend
echo Starting React Frontend...
start cmd /k "npm run dev"

echo Application launched.
echo Backend: http://localhost:8080
echo Frontend: http://localhost:5173 (usually)
pause
