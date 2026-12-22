@echo off
setlocal
title Meteo Viz System - Quick Start

set "ROOT=%~dp0"

if not exist "%ROOT%backend\package.json" (
  echo [ERROR] backend\package.json not found. Put this script in the project root.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] npm not found. Please install Node.js 18.18+ first.
  pause
  exit /b 1
)

echo.
echo ============================================================
echo   Meteo Viz System - Quick Start
echo   Backend:  http://localhost:3000
echo   Frontend: http://localhost:5173
echo ============================================================
echo.

if not exist "%ROOT%backend\node_modules" (
  echo [1/4] Installing backend dependencies...
  pushd "%ROOT%backend" && call npm install
  popd
)
if not exist "%ROOT%frontend\node_modules" (
  echo [2/4] Installing frontend dependencies...
  pushd "%ROOT%frontend" && call npm install
  popd
)

echo [3/4] Starting backend on port 3000...
start "meteo-viz-backend" /D "%ROOT%backend" cmd /k "npm run dev"

timeout /t 2 /nobreak >nul

echo [4/4] Starting frontend on port 5173...
start "meteo-viz-frontend" /D "%ROOT%frontend" cmd /k "npm run dev"

timeout /t 3 /nobreak >nul
start "" "http://localhost:5173"

echo.
echo Started. Close the two new windows to stop the services.
pause >nul
