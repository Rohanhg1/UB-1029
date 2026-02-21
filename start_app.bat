@echo off
echo Starting AI Dementia Guardian...

start "Backend Server" cmd /k "cd backend && venv\Scripts\activate && python app.py"
start "Frontend App" cmd /k "cd frontend && npm run dev"

timeout /t 3 /nobreak > nul

echo.
echo ============================================
echo  AI Dementia Guardian - Running!
echo ============================================
echo  [PC Browser]   http://localhost:5173
echo  [Phone Browser] http://10.174.9.149:5173
echo  [Backend API]  http://10.174.9.149:5000
echo.
echo  Make sure phone is on the SAME Wi-Fi!
echo ============================================
pause
