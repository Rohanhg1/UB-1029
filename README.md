# AI Dementia Guardian

A Progressive Web App (PWA) designed to assist dementia patients with face recognition, conversation summaries, and geofence safety.

## Requirements
- Python 3.8+
- Node.js 16+

## Setup
1. **Frontend Setup**:
   ```bash
   cd frontend
   npm install
   # Models are already downloaded to public/models
   ```

2. **Backend Setup**:
   ```bash
   cd backend
   python -m venv venv
   venv\Scripts\activate
   pip install -r requirements.txt
   ```
   
3. **Configuration**:
   - Create `.env` in `backend/` and add your `GEMINI_API_KEY`.

## Running the App
Double-click `start_app.bat` to launch both servers.
Or run manually:
- Backend: `python app.py` (in backend folder with venv activated)
- Frontend: `npm run dev` (in frontend folder)

## Features
- **Face Recognition**: Detects faces offline. Register family members in "Settings".
- **Live Transcript**: Real-time speech-to-text.
- **Geofencing**: Tracks location relative to home.
- **Offline Mode**: Core features work without internet.
- **PWA**: Installable app.
## AI 
 - Download ollama model locally in laptop(ollama qwen2.5:3b

## Tech Stack
- Frontend: React, Vite, TailwindCSS, Face-API.js, Leaflet
- Backend: Flask, Gemini API
- Storage: IndexedDB (Dexie.js)
