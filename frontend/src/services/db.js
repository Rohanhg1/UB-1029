import Dexie from 'dexie';
import { savePatientToBackend, getPatientFromBackend, saveFaceToBackend, getFacesFromBackend } from './api';

export const db = new Dexie('AIDementiaGuardianDB');

// Keep Dexie as cache/offline fallback if needed, but for now we sync direct.
db.version(1).stores({
    patients: '++id, name',
    faces: '++id, name, relationship',
    transcripts: '++id, timestamp',
    summaries: '++id, timestamp'
});

export const savePatientData = async (data) => {
    // 1. Save to Backend (Primary)
    const saved = await savePatientToBackend(data);

    // 2. Save to Local (Cache)
    await db.patients.clear();
    await db.patients.add(data);
    return saved;
};

export const getPatientData = async () => {
    // 1. Try Backend
    const backendData = await getPatientFromBackend();
    if (backendData) {
        // Update Cache
        await db.patients.clear();
        await db.patients.put(backendData);
        return backendData;
    }
    // 2. Fallback to Local
    return await db.patients.orderBy('id').first();
};

export const addFace = async (faceData) => {
    // Check limit on backend? Or just frontend check.
    const allFaces = await getFacesFromBackend();
    if (allFaces.length >= 10) {
        throw new Error("Max 10 faces allowed.");
    }

    // 1. Save to Backend
    await saveFaceToBackend(faceData);

    // 2. Update Local
    const cleanData = {
        ...faceData,
        embedding: Array.from(faceData.embedding)
    };
    return await db.faces.add(cleanData);
};

export const getAllFaces = async () => {
    // 1. Try Backend
    const backendFaces = await getFacesFromBackend();
    if (backendFaces && backendFaces.length > 0) {
        // Sync Cache (Optional, simplified here: just return backend data)
        // Updating local db might be good for offline fallback later
        await db.faces.clear();
        const cacheData = backendFaces.map(f => ({
            ...f,
            embedding: Array.from(f.embedding) // Dexie might not like Float32Array direct sometimes
        }));
        await db.faces.bulkPut(cacheData);
        return backendFaces;
    }

    // 2. Fallback
    const localFaces = await db.faces.toArray();
    return localFaces.map(f => ({
        ...f,
        embedding: new Float32Array(f.embedding)
    }));
};

export const saveTranscript = async (text) => {
    return await db.transcripts.add({
        text,
        timestamp: new Date().toISOString()
    });
};

export const resetDatabase = async () => {
    await db.delete();
    // Would need to clear backend too if we want full reset, but for now just local.
    window.location.reload();
};
