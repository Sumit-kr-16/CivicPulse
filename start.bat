@echo off
title CivicPulse Launcher
echo ========================================================
echo   CivicPulse - Civic Issue Reporting & Redressal System
echo ========================================================
echo.

:: Check Node.js
where node >nul 2>nul
if %ERRORLEVEL% neq 0 (
    echo [ERROR] Node.js is not found in your system PATH!
    echo Please install Node.js (v18 or higher) from https://nodejs.org
    echo.
    pause
    exit /b 1
)

:: Ensure server/.env exists
if not exist "server\.env" (
    if exist "server\.env.example" (
        echo [INFO] Creating server\.env from template...
        copy "server\.env.example" "server\.env" >nul
    )
)

:: Check if server node_modules exist, install if missing
if not exist "server\node_modules" (
    echo [INFO] Installing server dependencies (first run only)...
    cd server
    call npm install
    cd ..
    echo [INFO] Dependencies installed successfully!
    echo.
)

:: Check if client build exists; install and build if missing
if not exist "client\dist\index.html" (
    if not exist "client\node_modules" (
        echo [INFO] Installing client dependencies (first run only)...
        cd client
        call npm install
        cd ..
    )
    echo [INFO] Building frontend bundle...
    call npm --prefix client run build
    echo.
)

echo [INFO] Starting CivicPulse Server on http://localhost:5000 ...
echo [INFO] Press Ctrl+C in this window anytime to stop the server.
echo.

:: Launch browser in 3 seconds in background
start "" cmd /c "timeout /t 3 /nobreak >nul & start http://localhost:5000"

:: Start server
node server\index.js

pause
