import { io } from 'socket.io-client';

// Auto-detect backend URL (same logic as api.js)
const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
const LAN_IP = '10.174.9.149';
const SOCKET_URL = isLocalhost ? 'http://127.0.0.1:5000' : `http://${LAN_IP}:5000`;

// Singleton socket instance
let socket = null;

export const getSocket = () => {
    if (!socket) {
        socket = io(SOCKET_URL, {
            transports: ['websocket', 'polling'], // Try WebSocket first, fallback to polling
            reconnectionAttempts: 5,
            reconnectionDelay: 2000,
        });

        socket.on('connect', () => {
            console.log('[Socket] Connected:', socket.id);
        });

        socket.on('disconnect', (reason) => {
            console.warn('[Socket] Disconnected:', reason);
        });

        socket.on('connect_error', (err) => {
            console.warn('[Socket] Connection error (will retry):', err.message);
        });
    }
    return socket;
};

// --- EMITTERS ---

/** Emit when camera detects a known face */
export const emitFaceDetected = (personName, relationship) => {
    const s = getSocket();
    if (s.connected) {
        s.emit('face_detected', {
            name: personName,
            relationship: relationship || '',
            timestamp: new Date().toISOString()
        });
    }
};

/** Emit live transcript while speaking */
export const emitTranscriptUpdate = (text, personId) => {
    const s = getSocket();
    if (s.connected) {
        s.emit('transcript_update', {
            text,
            person_id: personId,
            timestamp: new Date().toISOString()
        });
    }
};

// --- LISTENERS ---

/** Called when ANY client saves a conversation (including this device) */
export const onConversationSaved = (callback) => {
    const s = getSocket();
    s.off('conversation_saved'); // Remove old listener first to avoid duplication
    s.on('conversation_saved', callback);
};

/** Called when another device detects a face */
export const onFaceDetected = (callback) => {
    const s = getSocket();
    s.off('face_detected');
    s.on('face_detected', callback);
};

/** Called when another device sends a transcript update */
export const onTranscriptUpdate = (callback) => {
    const s = getSocket();
    s.off('transcript_update');
    s.on('transcript_update', callback);
};

export const disconnectSocket = () => {
    if (socket) {
        socket.disconnect();
        socket = null;
    }
};
