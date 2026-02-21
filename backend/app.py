import os
import sqlite3
import requests
import json
from datetime import datetime
from flask import Flask, request, jsonify
from flask_cors import CORS
from flask_socketio import SocketIO, emit, join_room, leave_room
import io
from werkzeug.utils import secure_filename
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

app = Flask(__name__)
CORS(app, resources={r"/*": {"origins": "*"}})

# WebSocket Setup - same port as REST API
socketio = SocketIO(app, cors_allowed_origins="*", async_mode='threading')

# Database Setup
DB_NAME = "dementia.db"

def init_db():
    """Initialize SQLite database."""
    conn = sqlite3.connect(DB_NAME)
    cursor = conn.cursor()
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS conversations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            person_id TEXT NOT NULL,
            transcript TEXT,
            summary TEXT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    ''')
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS patients (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT,
            age INTEGER,
            language TEXT,
            emergency_contact TEXT,
            safe_radius INTEGER,
            details TEXT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    ''')
    # Store face descriptors as JSON string
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS faces (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            relationship TEXT,
            embedding TEXT, 
            details TEXT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    ''')
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS photos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            filepath TEXT NOT NULL,
            description TEXT,
            date TEXT,
            tags TEXT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    ''')
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS location_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            lat REAL NOT NULL,
            lng REAL NOT NULL,
            accuracy REAL,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    ''')
    conn.commit()
    conn.close()
    print(f"Database {DB_NAME} initialized.")

# Initialize DB on start
init_db()

# Ollama Settings
OLLAMA_URL = "http://localhost:11434/api/generate"
OLLAMA_MODEL = "qwen2.5:3b"

def fallback_summary(transcript):
    """Basic fallback summary if Ollama is down."""
    sentences = [s.strip() for s in transcript.replace("!", ".").replace("?", ".").split(".") if s.strip()]
    return ". ".join(sentences[:2]) + "." if sentences else "No summary available."

def detect_language(text):
    """Simple heuristic to detect input language by script."""
    for char in text:
        cp = ord(char)
        if 0x0900 <= cp <= 0x097F:  # Devanagari (Hindi)
            return "Hindi"
        if 0x0C80 <= cp <= 0x0CFF:  # Kannada
            return "Kannada"
    return "English"  # Default

def generate_summary(transcript, lang='English'):
    """
    Generate summary using local Ollama (qwen2.5:3b).
    lang: 'English', 'Hindi', or 'Kannada' — passed from frontend selection.
    """
    # Truncate for performance
    transcript = transcript[:1000]

    # Map language to script example so model knows exactly what to output
    script_hint = {
        'English': 'Latin script (English)',
        'Hindi': 'Devanagari script (Hindi)',
        'Kannada': 'Kannada script (ಕನ್ನಡ)'
    }.get(lang, 'Latin script (English)')

    prompt = f"""Summarize this conversation as a helpful Memory Assistant.

Output MUST be:
- In {lang} ({script_hint}) — no other language allowed
- Written as a friendly, natural paragraph (2-3 sentences)
- Capture the main details, plans, or memories discussed
- NO intro, NO explanation, just the summary paragraph

Conversation: {transcript}

{lang} summary:"""

    try:
        print(f"Sending request to Ollama ({OLLAMA_MODEL})...")
        response = requests.post(
            OLLAMA_URL,
            json={
                "model": OLLAMA_MODEL,
                "prompt": prompt,
                "stream": False,
                "options": {
                    "temperature": 0.4, # Slightly higher for more natural sentences
                    "num_predict": 100 # Allow larger summary length
                }
            },
            timeout=30 # 30s timeout for local inference
        )

        if response.status_code != 200:
            print(f"Ollama Error ({response.status_code}): {response.text}")
            return fallback_summary(transcript)

        data = response.json()
        summary = data.get("response", "").strip()

        # Post-processing
        summary = summary.replace("\n", " ").strip()
        summary = summary[:400] # Give more room for the paragraph
        
        # Ensure it ends with punctuation
        if summary and summary[-1] not in ".!?'\"":
            summary += "."

        return summary

    except Exception as e:
        print(f"Ollama Request Failed: {e}")
        return fallback_summary(transcript)

@app.route('/health', methods=['GET'])
def health_check():
    """Simple health check."""
    return jsonify({"status": "ok", "service": "AI Dementia Guardian (Offline/Ollama)"}), 200

@app.route('/', methods=['GET'])
def index():
    return "<h1>AI Backend (Offline) is Running</h1><p>Status: Online</p>"

@app.route('/test', methods=['GET'])
def test():
    return jsonify({"status": "backend working", "mode": "offline"}), 200

@app.route('/save_conversation', methods=['POST'])
def save_conversation():
    """
    Endpoints to save a conversation:
    1. Generates summary (Ollama).
    2. Saves to DB.
    3. Returns summary.
    """
    try:
        data = request.get_json()
        transcript = data.get('transcript', '')
        person_id = data.get('person_id', 'Guest')
        # Language sent from frontend UI selection: 'en-US', 'hi-IN', 'kn-IN'
        lang_code = data.get('language', 'en-US')
        lang_map = {'en-US': 'English', 'hi-IN': 'Hindi', 'kn-IN': 'Kannada'}
        lang = lang_map.get(lang_code, 'English')

        if not transcript:
            return jsonify({"error": "No transcript provided"}), 400

        print(f"Processing conversation for {person_id} in {lang}...")

        # 1. Generate Summary in the selected language
        summary = generate_summary(transcript, lang)
        print(f"Generated Summary ({lang}): {summary}")

        # 2. Save to DB
        conn = sqlite3.connect(DB_NAME)
        cursor = conn.cursor()
        cursor.execute("INSERT INTO conversations (person_id, transcript, summary) VALUES (?, ?, ?)", 
                       (person_id, transcript, summary))
        conn.commit()
        conn.close()
        print("Saved to DB.")

        # Broadcast via WebSocket to all connected clients
        socketio.emit('conversation_saved', {
            'person_id': person_id,
            'summary': summary,
            'timestamp': datetime.now().isoformat()
        })

        return jsonify({"summary": summary, "status": "saved"})

    except Exception as e:
        print(f"Error in /save_conversation: {e}")
        return jsonify({"error": str(e)}), 500

@app.route('/get_last_summary/<person_id>', methods=['GET'])
def get_last_summary(person_id):
    """
    Retrieve the latest summary for a specific person.
    """
    try:
        conn = sqlite3.connect(DB_NAME)
        cursor = conn.cursor()
        cursor.execute("""
            SELECT summary, timestamp 
            FROM conversations 
            WHERE person_id = ? 
            ORDER BY id DESC 
            LIMIT 1
        """, (person_id,))
        row = cursor.fetchone()
        conn.close()

        if row:
            return jsonify({
                "summary": row[0],
                "timestamp": row[1]
            })
        else:
            return jsonify({"summary": None, "message": "No previous record found."})

    except Exception as e:
        print(f"Error in /get_last_summary: {e}")
        return jsonify({"error": str(e)}), 500

@app.route('/translate', methods=['POST'])
def translate_text():
    """
    Offline Translation using Ollama (qwen2.5:3b).
    """
    try:
        data = request.get_json()
        text = data.get('text', '')
        target_lang = data.get('target_lang', 'en') # 'hi-IN', 'kn-IN', 'en-US'

        if not text:
             return jsonify({"translated_text": ""})

        # Map codes to language names for the prompt
        lang_map = {
            'hi-IN': 'Hindi',
            'kn-IN': 'Kannada',
            'en-US': 'English'
        }
        target_name = lang_map.get(target_lang, 'English')

        if target_name == 'English' and target_lang not in lang_map:
             return jsonify({"translated_text": text}) # Passthrough if unknown

        prompt = f"Translate this text to {target_name}. Output ONLY the translation. Text: {text}"

        print(f"Translating to {target_name}: {text[:50]}...")
        response = requests.post(
            OLLAMA_URL,
            json={
                "model": OLLAMA_MODEL,
                "prompt": prompt,
                "stream": False,
                "options": {"temperature": 0.3}
            },
            timeout=30
        )

        if response.status_code == 200:
             summary = response.json().get("response", "").strip()
             return jsonify({"translated_text": summary})
        
        return jsonify({"translated_text": text, "error": "Ollama failed"})

    except Exception as e:
        print(f"Translation Error: {e}")
        return jsonify({"translated_text": text})

# --- PATIENT & FACE SYNC ENDPOINTS ---

@app.route('/save_patient', methods=['POST'])
def save_patient():
    try:
        data = request.get_json()
        conn = sqlite3.connect(DB_NAME)
        cursor = conn.cursor()
        # Single patient for now - clear old
        cursor.execute("DELETE FROM patients")
        cursor.execute("INSERT INTO patients (name, age, language, emergency_contact, safe_radius, details) VALUES (?, ?, ?, ?, ?, ?)",
                       (data.get('name'), data.get('age'), data.get('language'), 
                        data.get('emergencyContact'),  # Match frontend key
                        data.get('safeRadius'),        # Match frontend key
                        data.get('details', '')))      # Default empty if missing
        conn.commit()
        conn.close()
        return jsonify({"status": "saved"})
    except Exception as e:
        print(f"Save Patient Error: {e}")
        return jsonify({"error": str(e)}), 500

@app.route('/get_patient', methods=['GET'])
def get_patient():
    try:
        conn = sqlite3.connect(DB_NAME)
        cursor = conn.cursor()
        cursor.execute("SELECT name, age, language, emergency_contact, safe_radius, details FROM patients ORDER BY id DESC LIMIT 1")
        row = cursor.fetchone()
        conn.close()
        if row:
            return jsonify({
                "name": row[0], 
                "age": row[1], 
                "language": row[2], 
                "emergencyContact": row[3], # Return camelCase for frontend
                "safeRadius": row[4],        # Return camelCase for frontend
                "details": row[5]
            })
        return jsonify(None)
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route('/save_face', methods=['POST'])
def save_face():
    try:
        data = request.get_json()
        # embedding is array, convert to json string
        embedding_json = json.dumps(data.get('embedding'))
        
        conn = sqlite3.connect(DB_NAME)
        cursor = conn.cursor()
        cursor.execute("INSERT INTO faces (name, relationship, embedding, details) VALUES (?, ?, ?, ?)",
                       (data.get('name'), data.get('relationship'), embedding_json, data.get('details')))
        conn.commit()
        conn.close()
        return jsonify({"status": "saved"})
    except Exception as e:
        print(f"Save Face Error: {e}")
        return jsonify({"error": str(e)}), 500

@app.route('/get_faces', methods=['GET'])
def get_faces():
    try:
        conn = sqlite3.connect(DB_NAME)
        cursor = conn.cursor()
        cursor.execute("SELECT name, relationship, embedding, details, id FROM faces")
        rows = cursor.fetchall()
        conn.close()
        
        faces = []
        for r in rows:
            faces.append({
                "name": r[0],
                "relationship": r[1],
                "embedding": json.loads(r[2]), # Convert back to array
                "details": r[3],
                "id": r[4]
            })
        return jsonify(faces)
    except Exception as e:
        print(f"Get Faces Error: {e}")
        return jsonify([])

# --- GEOFENCE SOS ENDPOINT ---

@app.route('/send-sos', methods=['POST'])
def send_sos():
    """
    Sends a WhatsApp SOS message to the caretaker via pywhatkit.
    Called by the frontend when the patient breaches the safe zone.
    
    HOW TO FIND YOUR LOCAL IPv4 (so phone can reach this server):
    - Windows: Open cmd → type 'ipconfig' → look for 'IPv4 Address' under your Wi-Fi adapter
    - Example: 10.174.9.149  → Phone opens http://10.174.9.149:5000
    """
    try:
        import pywhatkit

        data = request.get_json()
        maps_url = data.get('maps_url', 'Location unavailable')
        patient_name = data.get('patient_name', 'The patient')

        # ⚠️ UPDATE THIS: caretaker's WhatsApp number with country code (no + or spaces)
        CARETAKER_NUMBER = "+917760415092"  # Caretaker India number

        message = (
            f"🚨 SOS ALERT — AI Dementia Guardian 🚨\n\n"
            f"{patient_name} has moved outside the safe zone!\n\n"
            f"📍 Current Location:\n{maps_url}\n\n"
            f"Please check on them immediately."
        )

        print(f"[SOS] Sending WhatsApp to {CARETAKER_NUMBER}...")
        pywhatkit.sendwhatmsg_instantly(
            phone_no=CARETAKER_NUMBER,
            message=message,
            wait_time=15,      # seconds to wait for WhatsApp Web to load
            tab_close=True,    # close tab after sending
            close_time=3       # seconds before closing tab
        )
        print("[SOS] WhatsApp message sent successfully.")
        return jsonify({"status": "sent", "to": CARETAKER_NUMBER})

    except Exception as e:
        print(f"[SOS] WhatsApp send failed: {e}")
        # Don't crash — return error so frontend can fallback
        return jsonify({"status": "failed", "error": str(e)}), 500

# --- MEMORY LANE (REMINISCENCE THERAPY) ---

# Configure Upload Folder in the backend root
UPLOAD_FOLDER = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'static', 'uploads')
os.makedirs(UPLOAD_FOLDER, exist_ok=True)
app.config['UPLOAD_FOLDER'] = UPLOAD_FOLDER

@app.route('/api/upload', methods=['POST'])
def upload_photo():
    if 'photo' not in request.files:
        return jsonify({'error': 'No photo part in request'}), 400
        
    file = request.files['photo']
    if file.filename == '':
        return jsonify({'error': 'No selected file'}), 400
        
    description = request.form.get('description', '')
    date = request.form.get('date', '')
    tags = request.form.get('tags', '') # Expecting comma-separated tags
    
    if file:
        filename = secure_filename(file.filename)
        filepath = os.path.join(app.config['UPLOAD_FOLDER'], filename)
        file.save(filepath)
        
        # Save relative URL for frontend to fetch. Flask automatically serves from /static
        relative_filepath = f"/static/uploads/{filename}"
        
        conn = sqlite3.connect(DB_NAME)
        cursor = conn.cursor()
        cursor.execute('''
            INSERT INTO photos (filepath, description, date, tags)
            VALUES (?, ?, ?, ?)
        ''', (relative_filepath, description, date, tags))
        conn.commit()
        conn.close()
        
        return jsonify({'status': 'success', 'filepath': relative_filepath}), 201

@app.route('/api/photos', methods=['GET'])
def get_photos():
    tag = request.args.get('tag')
    conn = sqlite3.connect(DB_NAME)
    cursor = conn.cursor()
    
    if tag:
        # Fetch photos matching a specific tag (case-insensitive)
        query = "SELECT id, filepath, description, date, tags FROM photos WHERE tags LIKE ?"
        cursor.execute(query, (f"%{tag}%",))
    else:
        # Fetch all photos
        cursor.execute("SELECT id, filepath, description, date, tags FROM photos")
        
    rows = cursor.fetchall()
    conn.close()
    
    photos = [
        {"id": r[0], "filepath": r[1], "description": r[2], "date": r[3], "tags": r[4]} 
        for r in rows
    ]
    return jsonify(photos), 200

# --- LOCATION TRACKING ---

@app.route('/api/location', methods=['POST'])
def save_location():
    try:
        data = request.get_json()
        lat = data.get('lat')
        lng = data.get('lng')
        accuracy = data.get('accuracy')
        
        if lat is None or lng is None:
            return jsonify({"error": "Missing lat/lng"}), 400
            
        conn = sqlite3.connect(DB_NAME)
        cursor = conn.cursor()
        cursor.execute("INSERT INTO location_history (lat, lng, accuracy) VALUES (?, ?, ?)", 
                       (lat, lng, accuracy))
        conn.commit()
        conn.close()
        
        # Broadcast live location via WebSocket
        socketio.emit('location_update', {
            'lat': lat,
            'lng': lng,
            'accuracy': accuracy,
            'timestamp': datetime.now().isoformat()
        })
        
        return jsonify({"status": "saved"}), 201
    except Exception as e:
        print(f"Save Location Error: {e}")
        return jsonify({"error": str(e)}), 500

@app.route('/api/location/history', methods=['GET'])
def get_location_history():
    try:
        limit = request.args.get('limit', default=100, type=int)
        conn = sqlite3.connect(DB_NAME)
        cursor = conn.cursor()
        cursor.execute("SELECT lat, lng, accuracy, timestamp FROM location_history ORDER BY id DESC LIMIT ?", (limit,))
        rows = cursor.fetchall()
        conn.close()
        
        history = [
            {"lat": r[0], "lng": r[1], "accuracy": r[2], "timestamp": r[3]}
            for r in rows
        ]
        return jsonify(history), 200
    except Exception as e:
        print(f"Get Location History Error: {e}")
        return jsonify([]), 500

# --- WEBSOCKET EVENT HANDLERS ---

@socketio.on('connect')
def on_connect():
    print(f"[WS] Client connected: {request.sid}")
    emit('connected', {'message': 'WebSocket connected successfully', 'sid': request.sid})

@socketio.on('disconnect')
def on_disconnect():
    print(f"[WS] Client disconnected: {request.sid}")

@socketio.on('face_detected')
def on_face_detected(data):
    """Relay face detection events to all other connected clients."""
    print(f"[WS] Face detected: {data.get('name')}")
    emit('face_detected', data, broadcast=True, include_self=False)

@socketio.on('transcript_update')
def on_transcript_update(data):
    """Relay live transcript text to all other connected clients."""
    emit('transcript_update', data, broadcast=True, include_self=False)

if __name__ == '__main__':
    print("Starting with WebSocket support on port 5000...")
    socketio.run(app, debug=True, host='0.0.0.0', port=5000, allow_unsafe_werkzeug=True)
