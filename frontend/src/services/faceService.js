import * as faceapi from '@vladmandic/face-api';

const MODEL_URL = '/models';

export const loadModels = async () => {
    try {
        console.log("Loading FaceAPI models...");
        await Promise.all([
            faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
            faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
            faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL)
        ]);
        console.log("FaceAPI models loaded.");
    } catch (e) {
        console.error("Error loading models:", e);
    }
};

export const detectFaces = async (video) => {
    // ssdMobilenetv1 is better for recognition but slower. Tiny is fast but less accurate for descriptors.
    // Given the user is on a laptop ("developed on laptop"), let's try to upgrade to SSD Mobilenet if possible, 
    // but sticking to TinyFaceDetector for now as models are downloaded.
    // We will use higher input size for better accuracy.
    return await faceapi.detectAllFaces(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 512, scoreThreshold: 0.5 }))
        .withFaceLandmarks()
        .withFaceDescriptors();
};

export const createFaceMatcher = (knownFaces) => {
    if (!knownFaces || knownFaces.length === 0) return null;

    const labeledDescriptors = knownFaces
        // face-api strictly requires 128-dimensional Float32Array descriptors
        .filter(f => f.embedding && (f.embedding.length === 128 || (Object.keys(f.embedding).length === 128)))
        .map(f => {
            // Robust conversion: handle Array, Float32Array, or Object-like array
            let descriptor;
            if (f.embedding instanceof Float32Array) {
                descriptor = f.embedding;
            } else if (Array.isArray(f.embedding)) {
                descriptor = new Float32Array(f.embedding);
            } else {
                // Handle object case {0: x, 1: y...}
                descriptor = new Float32Array(Object.values(f.embedding));
            }

            return new faceapi.LabeledFaceDescriptors(f.name, [descriptor]);
        });

    if (labeledDescriptors.length === 0) return null;

    // Lower threshold = stricter matching.
    // 0.6 = very lenient (default), 0.4 = moderate, 0.32 = strict.
    // At 0.32, only very close face matches will be recognized as known.
    // Unknown faces will correctly show as "Unknown" instead of being matched to nearest person.
    return new faceapi.FaceMatcher(labeledDescriptors, 0.32);
};
