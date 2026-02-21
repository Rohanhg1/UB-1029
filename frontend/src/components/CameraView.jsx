import React, { useEffect, useRef, useState, useCallback } from 'react';
import { loadModels, detectFaces, createFaceMatcher } from '../services/faceService';
import { getLastSummary, translateText } from '../services/api';
import { getAllFaces, getPatientData } from '../services/db';
import { emitFaceDetected } from '../services/socketService';
import FlowyCarousel from './FlowyCarousel';
import { Camera, CameraOff, UserPlus, Activity, ShieldCheck, Globe, User, Sparkles } from 'lucide-react';

const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
const BACKEND_URL = isLocalhost ? 'http://127.0.0.1:5000' : 'http://10.174.9.149:5000';

const CameraView = ({ onAddFace, onPersonDetected, onShowMemories }) => {
    const videoRef = useRef(null);
    const containerRef = useRef(null);
    const [isModelLoaded, setIsModelLoaded] = useState(false);
    const [matcher, setMatcher] = useState(null);
    const [knownFaces, setKnownFaces] = useState([]);
    const [isCameraActive, setIsCameraActive] = useState(true);
    const [detectedPeople, setDetectedPeople] = useState([]);
    const [patientName, setPatientName] = useState('Loading...');
    const [language, setLanguage] = useState('en-US');
    const [memories, setMemories] = useState([]);
    const [activeKnownFace, setActiveKnownFace] = useState(null);
    const [cameraError, setCameraError] = useState('');
    const lastSpokenRef = useRef({});

    // Language Dictionaries
    const uiText = {
        'en-US': { title: "VisionGuard AI", subtitle: "Real-time Memory Assistant", system: "System Active", init: "Initializing...", lastInt: "Last Interaction", camOff: "Camera is turned off", noHistory: "No recent conversation history found." },
        'hi-IN': { title: "विज़नगार्ड एआई", subtitle: "वास्तविक समय मेमोरी सहायक", system: "सिस्टम सक्रिय", init: "प्रारंभ हो रहा है...", lastInt: "पिछली बातचीत", camOff: "कैमरा बंद है", noHistory: "कोई पिछला इतिहास नहीं मिला।" },
        'kn-IN': { title: "ವಿಷನ್‌ಗಾರ್ಡ್ ಎಐ", subtitle: "ನೈಜ ಸಮಯದ ಮೆಮೊರಿ ಸಹಾಯಕ", system: "ಸಿಸ್ಟಮ್ ಸಕ್ರಿಯವಾಗಿದೆ", init: "ಪ್ರಾರಂಭಿಸಲಾಗುತ್ತಿದೆ...", lastInt: "ಹಿಂದಿನ ಸಂವಾದ", camOff: "ಕ್ಯಾಮೆರಾ ಆಫ್ ಆಗಿದೆ", noHistory: "ಯಾವುದೇ ಇತ್ತೀಚಿನ ಸಂಭಾಷಣೆ ಇತಿಹಾಸ ಕಂಡುಬಂದಿಲ್ಲ." }
    };

    const t = uiText[language] || uiText['en-US'];

    useEffect(() => {
        const init = async () => {
            try {
                await loadModels();
                const faces = await getAllFaces();
                setKnownFaces(faces);
                setMatcher(createFaceMatcher(faces));

                const patient = await getPatientData();
                setPatientName(patient ? patient.name : "Unknown Patient");
            } catch (error) {
                console.error("CameraView Initialization Error:", error);
                setPatientName("Setup Error: " + (error.message || String(error)));
            } finally {
                setIsModelLoaded(true);
            }
        };
        init();
    }, []);

    // ─── MEMORY LANE FETCH ───────────────────────────
    useEffect(() => {
        if (activeKnownFace) {
            fetch(`${BACKEND_URL}/api/photos?tag=${activeKnownFace}`)
                .then(res => res.json())
                .then(data => {
                    if (data.length > 0) setMemories(data);
                })
                .catch(err => console.error("Memory fetch error", err));
        }
    }, [activeKnownFace]);

    useEffect(() => {
        if (isCameraActive) {
            startCamera();
        } else {
            stopCamera();
        }
        return () => stopCamera();
    }, [isCameraActive]);

    const startCamera = async () => {
        setCameraError('');
        try {
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                throw new Error("Your browser does not support camera access.");
            }

            const stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: "user",
                    width: { ideal: 1280 },
                    height: { ideal: 720 }
                }
            });

            if (videoRef.current) {
                videoRef.current.srcObject = stream;
                // Explicitly play to handle browser autoplay policies
                videoRef.current.onloadedmetadata = () => {
                    videoRef.current.play().catch(e => console.error("Video play failed:", e));
                };
            }
        } catch (err) {
            console.error("Error accessing camera:", err);
            if (err.name === 'NotAllowedError') {
                setCameraError("Camera access denied. Please click the lock icon in the address bar and Allow Camera.");
            } else if (err.name === 'NotFoundError') {
                setCameraError("No camera found on this device.");
            } else if (err.name === 'NotReadableError') {
                setCameraError("Camera is already in use by another application.");
            } else {
                setCameraError("Error: " + err.message);
            }
        }
    };

    const stopCamera = () => {
        if (videoRef.current && videoRef.current.srcObject) {
            videoRef.current.srcObject.getTracks().forEach(track => track.stop());
            videoRef.current.srcObject = null;
        }
    };

    const speak = useCallback(async (text) => {
        window.speechSynthesis.cancel();
        // If language is not English, translate before speaking (or use translated label if available)
        // For simplicity here, we assume 'text' passed is already appropriate or we translate it.
        // Actually, let's just speak what is passed for now, assuming logic handles translation.
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = language;
        window.speechSynthesis.speak(utterance);
    }, [language]);

    useEffect(() => {
        if (!isModelLoaded || !isCameraActive || !videoRef.current) return;

        const interval = setInterval(async () => {
            if (videoRef.current && videoRef.current.readyState === 4) {
                const video = videoRef.current;
                const detections = await detectFaces(video);

                // Process Detections
                const people = await Promise.all(detections.map(async (det) => {
                    const { box } = det.detection;
                    let label = "Unknown";
                    let relationship = "";
                    let summary = null;
                    let displayLabel = "Unknown";
                    let displayRel = "";

                    if (matcher) {
                        const match = matcher.findBestMatch(det.descriptor);
                        if (match.label !== 'unknown') {
                            label = match.label;
                            const faceData = knownFaces.find(f => f.name === label);
                            if (faceData) {
                                relationship = faceData.relationship;

                                // Fetch Summary (Cached)
                                if (!lastSpokenRef.current[`summary_${label}`] || (Date.now() - lastSpokenRef.current[`summary_${label}`] > 5000)) {
                                    getLastSummary(label).then(s => {
                                        if (s) {
                                            lastSpokenRef.current[`text_${label}`] = s;
                                            lastSpokenRef.current[`summary_${label}`] = Date.now();
                                        }
                                    });
                                }
                                summary = lastSpokenRef.current[`text_${label}`];
                            }
                        }
                    }

                    // Translate Content if needed
                    displayLabel = label;
                    displayRel = relationship;

                    if (language !== 'en-US') {
                        if (label !== "Unknown") {
                            // Heuristic: Don't translate names usually, but translate relations
                            if (relationship) {
                                // Simple cache for relation translation could be added here
                                // For now, let's just try to map common ones or fetch
                                // To avoid async lag in render loop, we might need a separate effect or cache.
                                // Let's use a quick lookup for common ones if possible, or async properly.
                                // Async inside map is fine with Promise.all
                                if (!lastSpokenRef.current[`rel_trans_${relationship}_${language}`]) {
                                    const tr = await translateText(relationship, language);
                                    lastSpokenRef.current[`rel_trans_${relationship}_${language}`] = tr;
                                }
                                displayRel = lastSpokenRef.current[`rel_trans_${relationship}_${language}`];
                            }

                            if (summary) {
                                if (!lastSpokenRef.current[`sum_trans_${summary.substring(0, 10)}_${language}`]) {
                                    const ts = await translateText(summary, language);
                                    lastSpokenRef.current[`sum_trans_${summary.substring(0, 10)}_${language}`] = ts;
                                }
                                summary = lastSpokenRef.current[`sum_trans_${summary.substring(0, 10)}_${language}`];
                            }
                        } else {
                            // Translate "Unknown"
                            if (!lastSpokenRef.current[`unknown_${language}`]) {
                                const u = await translateText("Unknown", language);
                                lastSpokenRef.current[`unknown_${language}`] = u;
                            }
                            displayLabel = lastSpokenRef.current[`unknown_${language}`];
                        }
                    }

                    // Audio Feedback (Debounced per person - every 20s)
                    const now = Date.now();
                    if (label !== "Unknown" && (!lastSpokenRef.current[label] || now - lastSpokenRef.current[label] > 20000)) {
                        // 1. Speak the person's name
                        const nameText = language === 'en-US' ? `This is ${label}.` : `${displayLabel} है।`;
                        speak(nameText);
                        lastSpokenRef.current[label] = now;

                        // 2. After a short delay, speak the summary too (if available)
                        if (summary) {
                            setTimeout(() => {
                                speak(summary);
                            }, 2000); // 2s delay after name
                        }
                    }

                    return {
                        id: label + relationship,
                        label: displayLabel,
                        relationship: displayRel,
                        summary,
                        box: { x: box.x, y: box.y, width: box.width, height: box.height }
                    };
                }));

                setDetectedPeople(people);

                // Emit WebSocket event for each known person detected
                const knownPeople = people.filter(p => p.label !== "Unknown" && p.label !== lastSpokenRef.current[`ws_emitted`]);
                if (knownPeople.length > 0) {
                    knownPeople.forEach(p => emitFaceDetected(p.label, p.relationship));
                    lastSpokenRef.current[`ws_emitted`] = knownPeople[0].label;
                }

                // Notify Parent of prominent person
                if (onPersonDetected && people.length > 0) {
                    // Prefer known people over unknown
                    const known = people.find(p => p.label !== "Unknown");
                    if (known) {
                        onPersonDetected(known.label);
                        if (activeKnownFace !== known.label) {
                            setActiveKnownFace(known.label);
                        }
                    } else {
                        // Optional: Handle unknown or don't switch
                    }
                }
            }
        }, 500);

        return () => clearInterval(interval);
    }, [isModelLoaded, isCameraActive, matcher, knownFaces, speak, language, onPersonDetected]);

    return (
        <div ref={containerRef} className="relative w-full h-full bg-slate-50 overflow-hidden flex flex-col">

            {/* --- TOP HEADER --- */}
            <div className="absolute top-0 left-0 right-0 z-20 p-6 flex justify-between items-start bg-gradient-to-b from-slate-900/60 to-transparent pointer-events-none">
                <div className="flex flex-col">
                    {/* Minimal Memory Match Icon - Top Left */}
                    {memories.length > 0 && (
                        <button
                            onClick={() => onShowMemories && onShowMemories(activeKnownFace, memories)}
                            className="pointer-events-auto bg-indigo-600 hover:bg-indigo-700 text-white p-2 rounded-lg shadow-xl mb-3 border border-white/20 transition-all hover:scale-110 active:scale-95 flex items-center justify-center relative group animate-in zoom-in"
                            title={`View ${memories.length} Memories of ${activeKnownFace}`}
                        >
                            <Sparkles size={20} className="text-yellow-400 group-hover:rotate-12 transition-transform" />
                            <div className="absolute -top-1 -right-1 bg-red-500 text-white text-[8px] font-black w-4 h-4 rounded-full flex items-center justify-center shadow-sm border border-white">
                                {memories.length}
                            </div>
                        </button>
                    )}
                    <h1 className="text-white font-bold text-2xl tracking-tight drop-shadow-md flex items-center gap-2">
                        <ShieldCheck className="text-emerald-400" />
                        {t.title}
                    </h1>
                    <p className="text-slate-200 text-sm font-medium ml-8 opacity-80">{t.subtitle}</p>

                    {/* patient context */}
                    <div className="mt-2 ml-8 flex items-center gap-2 text-emerald-300 bg-emerald-900/30 px-3 py-1 rounded-full border border-emerald-500/30 backdrop-blur-sm w-fit">
                        <User size={14} />
                        <span className="text-xs font-bold uppercase tracking-wider">Patient: {patientName}</span>
                    </div>
                </div>

                <div className="flex flex-col items-end gap-3 pointer-events-auto">
                    {/* Status Badge */}
                    <div className="flex items-center gap-2 bg-white/10 backdrop-blur-md px-3 py-1.5 rounded-full border border-white/20 shadow-sm mb-1">
                        <div className={`w-2.5 h-2.5 rounded-full ${isModelLoaded ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
                        <span className="text-white text-xs font-semibold tracking-wide">
                            {isModelLoaded ? t.system : t.init}
                        </span>
                    </div>

                    {/* Language Selector */}
                    <div className="relative group">
                        <div className="absolute inset-0 bg-white/20 rounded-lg blur-sm group-hover:bg-white/30 transition-all" />
                        <div className="relative bg-white/10 backdrop-blur-md border border-white/20 rounded-lg overflow-hidden flex items-center">
                            <div className="p-2 text-white border-r border-white/10">
                                <Globe size={18} />
                            </div>
                            <select
                                value={language}
                                onChange={(e) => setLanguage(e.target.value)}
                                className="bg-transparent text-white text-sm font-medium py-2 pl-2 pr-8 outline-none border-none cursor-pointer appearance-none hover:bg-white/5"
                            >
                                <option value="en-US" className="text-slate-900">English</option>
                                <option value="hi-IN" className="text-slate-900">हिंदी (Hindi)</option>
                                <option value="kn-IN" className="text-slate-900">ಕನ್ನಡ (Kannada)</option>
                            </select>
                        </div>
                    </div>
                </div>
            </div>

            {/* --- MAIN CAMERA AREA --- */}
            <div className="flex-1 relative flex items-center justify-center bg-black overflow-hidden">
                {/* Memory Match Notification (Simplified/Relocated to top) */}

                {isCameraActive ? (
                    <>
                        {cameraError && (
                            <div className="absolute inset-0 z-50 flex flex-col items-center justify-center p-8 text-center bg-slate-900/90 backdrop-blur-md">
                                <div className="w-16 h-16 bg-red-500/20 text-red-500 rounded-full flex items-center justify-center mb-4">
                                    <CameraOff size={32} />
                                </div>
                                <h3 className="text-white font-bold text-lg mb-2">Camera Access Failed</h3>
                                <p className="text-slate-300 text-sm max-w-xs">{cameraError}</p>
                                <button
                                    onClick={startCamera}
                                    className="mt-6 px-6 py-2 bg-white text-slate-900 rounded-full font-bold text-sm hover:bg-slate-100 transition-colors"
                                >
                                    Try Again
                                </button>
                            </div>
                        )}
                        <video
                            ref={videoRef}
                            autoPlay
                            playsInline
                            muted
                            className="absolute inset-0 w-full h-full object-cover transform scale-x-[-1]"
                        />

                        {detectedPeople.map((person, idx) => (
                            <div
                                key={idx}
                                style={{
                                    position: 'absolute',
                                    left: person.box.x,
                                    top: person.box.y,
                                    width: person.box.width,
                                    height: person.box.height
                                }}
                                className="pointer-events-none border-2 border-emerald-500 rounded-xl shadow-[0_0_15px_rgba(16,185,129,0.3)]"
                            >
                                {/* Card appears DIRECTLY BELOW the face box, centered */}
                                <div className="absolute top-full left-1/2 -translate-x-1/2 mt-4 w-64 z-50">
                                    <div className="bg-white/95 backdrop-blur-xl rounded-2xl p-4 shadow-2xl border-2 border-emerald-500/30 animate-in slide-in-from-top-2 fade-in duration-300">
                                        <div className="flex items-center justify-between mb-2">
                                            <h3 className="text-base font-bold text-slate-900 leading-none">
                                                {person.label}
                                            </h3>
                                            {person.relationship && (
                                                <span className="bg-emerald-600 text-white text-[10px] font-bold px-2 py-1 rounded-full uppercase tracking-wider shadow-sm">
                                                    {person.relationship}
                                                </span>
                                            )}
                                        </div>

                                        <div className="bg-slate-50/80 rounded-lg p-2.5 border border-slate-200">
                                            <p className="text-[9px] uppercase text-slate-400 font-bold mb-1 flex items-center gap-1">
                                                <Activity size={10} className="text-emerald-500" /> {t.lastInt}
                                            </p>
                                            <p className="text-xs text-slate-700 font-semibold leading-relaxed line-clamp-4">
                                                {person.summary || t.noHistory}
                                            </p>
                                        </div>

                                        {/* Pointy arrow directed at the face */}
                                        <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-3 h-3 bg-white rotate-45 border-l border-t border-emerald-500/20" />
                                    </div>
                                </div>
                            </div>
                        ))}
                    </>
                ) : (
                    <div className="flex flex-col items-center justify-center text-slate-500">
                        <div className="w-20 h-20 bg-slate-800 rounded-full flex items-center justify-center mb-4 text-slate-600">
                            <CameraOff size={32} />
                        </div>
                        <p className="font-medium tracking-wide">{t.camOff}</p>
                    </div>
                )}
            </div>

            {/* --- BOTTOM CONTROLS --- */}
            <div className="absolute bottom-8 left-0 right-0 z-30 flex items-center justify-center gap-6 pointer-events-none">
                <button
                    onClick={onAddFace}
                    className="pointer-events-auto w-12 h-12 bg-white/10 backdrop-blur-md rounded-full flex items-center justify-center text-white hover:bg-white/20 transition-all border border-white/10 shadow-lg"
                    title="Add New Face"
                >
                    <UserPlus size={20} />
                </button>

                <button
                    onClick={() => setIsCameraActive(!isCameraActive)}
                    className="pointer-events-auto w-16 h-16 bg-white rounded-full flex items-center justify-center text-slate-900 hover:scale-105 active:scale-95 transition-all shadow-[0_0_20px_rgba(255,255,255,0.3)] border-4 border-slate-200/50"
                >
                    {isCameraActive ? <Camera size={28} className="text-emerald-600" /> : <CameraOff size={28} className="text-slate-400" />}
                </button>

                <div className="w-12 h-12" />
            </div>

        </div>
    );
};

export default CameraView;
