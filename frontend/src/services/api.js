import axios from 'axios';

// Auto-detect backend URL - LAN IP when on phone, localhost on PC
const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
const LAN_IP = '10.174.9.149';
const API_URL = isLocalhost ? 'http://127.0.0.1:5000' : `http://${LAN_IP}:5000`;

export const checkBackendHealth = async () => {
    try {
        const res = await axios.get(`${API_URL}/health`);
        console.log("Health Check:", res.data);
        return true;
    } catch (error) {
        console.error("Health Check Failed:", error);
        return false;
    }
};

// Replaced summarizeConversation with saveConversation as per Offline Migration
export const saveConversation = async (text, personId = 'Guest', language = 'en-US') => {
    try {
        console.log("Saving conversation...", { text, personId, language });
        const response = await axios.post(`${API_URL}/save_conversation`, {
            transcript: text,
            person_id: personId,
            language: language       // Pass selected language to backend
        });

        if (response.data && response.data.summary) {
            return response.data.summary;
        }
        return "Summary saved.";
    } catch (error) {
        console.error("Save Error:", error);
        return "Offline Mode: Saved locally.";
    }
};

export const getLastSummary = async (personId) => {
    try {
        const response = await axios.get(`${API_URL}/get_last_summary/${personId}`);
        if (response.data && response.data.summary) {
            return response.data.summary;
        }
        return null;
    } catch (error) {
        console.error("Fetch Summary Error:", error);
        return null;
    }
};

export const translateText = async (text, targetLang = 'en-US') => {
    try {
        const response = await axios.post(`${API_URL}/translate`, {
            text,
            target_lang: targetLang
        });
        return response.data.translated_text;
    } catch (error) {
        console.error("Translation error:", error);
        return text;
    }
};
// --- SYNC API ---
export const savePatientToBackend = async (data) => {
    try {
        await axios.post(`${API_URL}/save_patient`, data);
        return true;
    } catch (e) {
        console.error("Backend Save Patient Error:", e);
        return false;
    }
};

export const getPatientFromBackend = async () => {
    try {
        const res = await axios.get(`${API_URL}/get_patient`);
        return res.data;
    } catch (e) {
        console.error("Backend Get Patient Error:", e);
        return null;
    }
};

export const saveFaceToBackend = async (faceData) => {
    try {
        // embedding is Float32Array, convert to normal array
        const payload = {
            ...faceData,
            embedding: Array.from(faceData.embedding)
        };
        await axios.post(`${API_URL}/save_face`, payload);
        return true;
    } catch (e) {
        console.error("Backend Save Face Error:", e);
        return false;
    }
};

export const getFacesFromBackend = async () => {
    try {
        const res = await axios.get(`${API_URL}/get_faces`);

        return res.data.map(f => {
            // Check if embedding was stored as an Object `{0: x, 1: y}` instead of `[x, y]`
            let embArray = [];
            if (Array.isArray(f.embedding)) {
                embArray = f.embedding;
            } else if (f.embedding && typeof f.embedding === 'object') {
                embArray = Object.values(f.embedding);
            }

            return {
                ...f,
                embedding: new Float32Array(embArray)
            };
        });
    } catch (e) {
        console.error("Backend Get Faces Error:", e);
        return [];
    }
};
// --- LOCATION SYNC ---
export const saveLocationToBackend = async (lat, lng, accuracy) => {
    try {
        await axios.post(`${API_URL}/api/location`, { lat, lng, accuracy });
        return true;
    } catch (e) {
        console.error("Backend Save Location Error:", e);
        return false;
    }
};

export const getLocationHistoryFromBackend = async (limit = 100) => {
    try {
        const res = await axios.get(`${API_URL}/api/location/history?limit=${limit}`);
        return res.data;
    } catch (e) {
        console.error("Backend Get Location History Error:", e);
        return [];
    }
};
