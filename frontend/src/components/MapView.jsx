import React, { useEffect, useState, useRef, useCallback } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Circle, Polyline } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import icon from 'leaflet/dist/images/marker-icon.png';
import iconShadow from 'leaflet/dist/images/marker-shadow.png';
import { getPatientData, savePatientData } from '../services/db';
import { saveLocationToBackend, getLocationHistoryFromBackend } from '../services/api';
import * as turf from '@turf/turf';
import { History, Map as MapIcon, Clock } from 'lucide-react';

// Fix default Leaflet icon
let DefaultIcon = L.icon({ iconUrl: icon, shadowUrl: iconShadow, iconSize: [25, 41], iconAnchor: [12, 41] });
L.Marker.prototype.options.icon = DefaultIcon;

// ✅ Caretaker WhatsApp number (no + or spaces)
const CARETAKER_WHATSAPP = "917760415092"; // +91 7760415092

// Backend URL — auto-detects PC vs phone
const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
const BACKEND_URL = isLocalhost ? 'http://127.0.0.1:5000' : 'http://10.174.9.149:5000';

const SAFE_RADIUS_METERS = 200;    // Safe zone boundary (shown on map)
const SOS_DELAY_MS = 20000;       // Wait 20s before sending SOS (patient may return)

const MapView = () => {
    const [position, setPosition] = useState(null);       // [lat, lng] live position
    const [accuracy, setAccuracy] = useState(null);       // GPS accuracy in metres
    const [home, setHome] = useState(null);               // [lat, lng] home pin
    const [isSafe, setIsSafe] = useState(true);           // inside safe zone?
    const [isSimulating, setIsSimulating] = useState(false); // TEST EXIT mode
    const [distanceMeters, setDistanceMeters] = useState(null);
    const [sosStatus, setSosStatus] = useState('');       // '' | 'pending' | 'sending' | 'sent' | 'failed'
    const [countdown, setCountdown] = useState(null);     // seconds until SOS sends
    const [history, setHistory] = useState([]);           // location history points
    const [showHistory, setShowHistory] = useState(false); // toggle path view
    const [trackingActive, setTrackingActive] = useState(true);

    const homeRef = useRef(null);          // lat/lng object for calculations
    const lastSyncRef = useRef(0);         // timestamp of last backend sync
    const syncInterval = 30000;            // sync to backend every 30 seconds
    const patientNameRef = useRef('Patient');
    const alertTimerRef = useRef(null);    // 20s SOS delay timer
    const countdownRef = useRef(null);     // countdown interval

    // ─── Load patient home location ───────────────────────────────────────────
    useEffect(() => {
        const loadData = async () => {
            const data = await getPatientData();
            if (data) {
                patientNameRef.current = data.name || 'Patient';
                if (data.homeLocation) {
                    homeRef.current = { lat: data.homeLocation.lat, lng: data.homeLocation.lng };
                    setHome([data.homeLocation.lat, data.homeLocation.lng]);
                }
            }
        };
        loadData();
    }, []);

    // ─── SOS trigger after 20s delay ─────────────────────────────────────────
    const triggerSOS = useCallback(async (coords) => {
        setSosStatus('sending');
        setCountdown(null);
        const mapsUrl = `https://www.google.com/maps?q=${coords[0]},${coords[1]}`;
        try {
            const res = await fetch(`${BACKEND_URL}/send-sos`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ maps_url: mapsUrl, patient_name: patientNameRef.current })
            });
            const data = await res.json();
            setSosStatus(data.status === 'sent' ? 'sent' : 'failed');
        } catch (e) {
            console.error('[SOS] Error:', e);
            setSosStatus('failed');
        }
    }, []);

    // ─── Safety check with 20s grace period ──────────────────────────────────
    const checkSafety = useCallback((currentPos, isSim) => {
        if (!homeRef.current) return; // no home set yet

        // turf uses [lng, lat] — note reversed order
        const from = turf.point([currentPos[1], currentPos[0]]);
        const to = turf.point([homeRef.current.lng, homeRef.current.lat]);
        const dist = Math.round(turf.distance(from, to, { units: 'kilometers' }) * 1000);
        setDistanceMeters(dist);

        const physicallyInsideZone = dist <= SAFE_RADIUS_METERS;
        const effectivelySafe = physicallyInsideZone && !isSim;

        setIsSafe(effectivelySafe);

        if (!effectivelySafe) {
            // Moved outside — start 20s countdown before SOS (if not already running)
            if (!alertTimerRef.current) {
                setSosStatus('pending');
                let secs = Math.round(SOS_DELAY_MS / 1000);
                setCountdown(secs);

                countdownRef.current = setInterval(() => {
                    secs -= 1;
                    setCountdown(secs);
                    if (secs <= 0) clearInterval(countdownRef.current);
                }, 1000);

                alertTimerRef.current = setTimeout(() => {
                    clearInterval(countdownRef.current);
                    triggerSOS(currentPos);
                    alertTimerRef.current = null;
                }, SOS_DELAY_MS);
            }
        } else {
            // Returned to safe zone — cancel pending SOS
            if (alertTimerRef.current) {
                clearTimeout(alertTimerRef.current);
                clearInterval(countdownRef.current);
                alertTimerRef.current = null;
                countdownRef.current = null;
                setSosStatus('');
                setCountdown(null);
            }
        }
    }, [triggerSOS]);

    // ─── Set Current Location as Home ─────────────────────────────────────────
    const handleSetHome = async () => {
        if (!position) return;
        if (!window.confirm("Set your current GPS location as the Safe Zone Home?")) return;

        const data = await getPatientData() || { name: patientNameRef.current };
        const newData = { ...data, homeLocation: { lat: position[0], lng: position[1] }, safeRadius: SAFE_RADIUS_METERS };
        await savePatientData(newData);

        homeRef.current = { lat: position[0], lng: position[1] };
        setHome(position);
        checkSafety(position, isSimulating);
        alert("Home location updated successfully! You are now 0m from home.");
    };

    // ─── GPS watchPosition ────────────────────────────────────────────────────
    useEffect(() => {
        if (!navigator.geolocation) return;

        const watcher = navigator.geolocation.watchPosition(
            (pos) => {
                const newPos = [pos.coords.latitude, pos.coords.longitude];
                setAccuracy(pos.coords.accuracy);
                setPosition(newPos);

                // Sync to backend periodically
                const now = Date.now();
                if (trackingActive && now - lastSyncRef.current > syncInterval) {
                    saveLocationToBackend(newPos[0], newPos[1], pos.coords.accuracy);
                    lastSyncRef.current = now;

                    // If showing history, refresh it
                    if (showHistory) fetchHistory();
                }

                // First fix: if no home set, use current position as home
                if (!homeRef.current) {
                    homeRef.current = { lat: newPos[0], lng: newPos[1] };
                    setHome(newPos);
                    console.log('[MapView] No home configured — using first GPS fix as home');
                    return;
                }

                checkSafety(newPos, isSimulating);
            },
            (err) => console.error('[GPS Error]', err.message),
            { enableHighAccuracy: true, timeout: 30000, maximumAge: 0 }
        );

        return () => {
            navigator.geolocation.clearWatch(watcher);
            clearTimeout(alertTimerRef.current);
            clearInterval(countdownRef.current);
        };
    }, [checkSafety, isSimulating, trackingActive, showHistory]);

    // ─── Fetch History ────────────────────────────────────────────────────────
    const fetchHistory = async () => {
        const data = await getLocationHistoryFromBackend(50);
        if (data && data.length > 0) {
            // Reverse so it's chronologically forward for Polyline if needed, 
            // but Polyline just needs dots. The backend returns newest first.
            const points = data.map(p => [p.lat, p.lng]);
            setHistory(points);
        }
    };

    useEffect(() => {
        if (showHistory) fetchHistory();
    }, [showHistory]);

    // ─── Re-check safety when simulation toggle changes ───────────────────────
    useEffect(() => {
        if (position) checkSafety(position, isSimulating);
    }, [isSimulating]);

    // ─── Manual WhatsApp fallback ─────────────────────────────────────────────
    const openWhatsAppFallback = () => {
        const mapsUrl = position
            ? `https://www.google.com/maps?q=${position[0]},${position[1]}`
            : 'Location unavailable';
        const msg = encodeURIComponent(
            `🚨 SOS — AI Dementia Guardian\n${patientNameRef.current} left safe zone!\n📍 ${mapsUrl}`
        );
        window.open(`https://wa.me/${CARETAKER_WHATSAPP}?text=${msg}`, '_blank');
    };

    if (!position) return (
        <div className="p-8 text-center text-slate-500">
            <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="font-medium">Acquiring GPS location...</p>
            <p className="text-xs mt-1 opacity-60">Please allow location access when prompted</p>
        </div>
    );

    const zoneColor = isSafe ? '#16a34a' : '#ef4444'; // green safe / red breach

    return (
        <div className="flex flex-col h-full">

            {/* ── Breach Alert Banner ─────────────────────────────────────── */}
            {!isSafe && (
                <div className="bg-red-600 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-sm">
                        🚨 OUTSIDE SAFE ZONE — {distanceMeters}m from home
                        {sosStatus === 'pending' && countdown !== null &&
                            <span className="text-yellow-200 ml-2">SOS in {countdown}s…</span>}
                        {sosStatus === 'sending' &&
                            <span className="text-yellow-200 ml-2">Sending SOS…</span>}
                        {sosStatus === 'sent' &&
                            <span className="text-green-200 ml-2">✓ WhatsApp Sent</span>}
                        {sosStatus === 'failed' &&
                            <span className="text-yellow-100 ml-2">⚠ Auto-send failed</span>}
                    </div>
                    <button onClick={openWhatsAppFallback}
                        className="bg-white text-red-600 text-xs font-bold px-3 py-1.5 rounded-full hover:bg-red-50 shrink-0">
                        📱 Send WhatsApp Manually
                    </button>
                </div>
            )}

            {/* ── Status Bar ─────────────────────────────────────────────── */}
            <div className={`px-4 py-2 text-xs font-medium flex flex-wrap items-center gap-2 ${isSafe ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
                <span className={`w-2 h-2 rounded-full flex-shrink-0 ${isSafe ? 'bg-green-500' : 'bg-red-500 animate-pulse'}`} />
                {isSafe ? '✓ Inside safe zone' : '⚠ Outside safe zone'}
                {distanceMeters !== null &&
                    <span className="ml-auto text-slate-400">{distanceMeters}m from home</span>}
                {accuracy !== null &&
                    <span className="text-slate-400">GPS ±{Math.round(accuracy)}m</span>}
                {isSimulating &&
                    <span className="bg-orange-500 text-white text-[10px] px-2 py-0.5 rounded-full font-bold">SIMULATION</span>}
            </div>

            {/* ── Map ────────────────────────────────────────────────────── */}
            <div className="flex-1 relative">
                <MapContainer center={position} zoom={18} style={{ height: '100%', width: '100%' }}>
                    <TileLayer
                        attribution='&copy; OpenStreetMap contributors'
                        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                    />

                    {/* Patient live position marker */}
                    <Marker position={position}>
                        <Popup>
                            <div className="text-center">
                                <p className="font-bold flex items-center justify-center gap-1">
                                    <MapIcon size={14} className="text-blue-500" /> Patient Location
                                </p>
                                <p className="text-[10px] text-slate-500">{position[0].toFixed(6)}, {position[1].toFixed(6)}</p>
                                <div className="mt-1 pt-1 border-t border-slate-100 flex items-center justify-center gap-1 text-[10px] text-emerald-600 font-bold">
                                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> Live Tracking Active
                                </div>
                            </div>
                        </Popup>
                    </Marker>

                    {/* History Polyline */}
                    {showHistory && history.length > 1 && (
                        <Polyline
                            positions={history}
                            pathOptions={{ color: '#6366f1', weight: 4, opacity: 0.6, dashArray: '10, 10' }}
                        />
                    )}

                    {/* History dots (smaller circles for each point) */}
                    {showHistory && history.map((point, idx) => (
                        <Circle
                            key={`hist-${idx}`}
                            center={point}
                            radius={2}
                            pathOptions={{ color: '#4338ca', fillColor: '#4338ca', fillOpacity: 0.8 }}
                        />
                    ))}

                    {/* GPS accuracy radius (blue, semi-transparent) */}
                    {accuracy && (
                        <Circle center={position} radius={accuracy}
                            pathOptions={{ color: '#3b82f6', fillColor: '#3b82f6', fillOpacity: 0.15, weight: 1 }} />
                    )}

                    {/* Home marker + safe zone circle */}
                    {home && (
                        <>
                            <Marker position={home}>
                                <Popup>🏠 Home — Safe Zone Center</Popup>
                            </Marker>
                            <Circle center={home} radius={SAFE_RADIUS_METERS}
                                pathOptions={{
                                    color: zoneColor,
                                    fillColor: zoneColor,
                                    fillOpacity: 0.12,
                                    weight: 2.5,
                                    dashArray: isSafe ? '' : '6 4'
                                }} />
                        </>
                    )}
                </MapContainer>

                {/* Tracking & History controls (top-right overlay) */}
                <div className="absolute top-4 right-4 z-[1000] flex flex-col gap-2">
                    <button
                        onClick={() => setShowHistory(!showHistory)}
                        className={`p-3 rounded-full shadow-2xl transition-all border flex items-center gap-2 font-bold text-xs ${showHistory ? 'bg-indigo-600 text-white border-indigo-500 scale-105' : 'bg-white text-indigo-600 border-indigo-100 hover:bg-slate-50'}`}
                        title={showHistory ? "Hide Path" : "Show Path"}
                    >
                        <History size={18} />
                        {showHistory ? "Hide Trail" : "Show History Trail"}
                    </button>

                    <button
                        onClick={() => setTrackingActive(!trackingActive)}
                        className={`p-3 rounded-full shadow-2xl transition-all border flex items-center gap-2 font-bold text-xs ${trackingActive ? 'bg-emerald-50 text-emerald-600 border-emerald-200' : 'bg-slate-100 text-slate-400 border-slate-200'}`}
                    >
                        <div className={`w-2 h-2 rounded-full ${trackingActive ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
                        {trackingActive ? "Tracking On" : "Tracking Paused"}
                    </button>
                </div>

                {/* Utilities overlay (bottom-left) */}
                <div className="absolute bottom-4 left-4 z-[1000] flex flex-col gap-2">
                    <button
                        onClick={handleSetHome}
                        className="text-xs font-bold px-4 py-2 rounded-full shadow-lg transition-colors bg-white text-blue-600 border border-blue-200 hover:bg-blue-50 text-left w-max"
                    >
                        🏠 Set Current Location as Home
                    </button>

                    <button
                        onClick={() => setIsSimulating(s => !s)}
                        className={`text-xs font-bold px-4 py-2 rounded-full shadow-lg transition-colors w-max ${isSimulating
                            ? 'bg-orange-500 text-white hover:bg-orange-600'
                            : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                            }`}
                    >
                        {isSimulating ? '↩ Cancel Simulation' : '⚡ TEST EXIT'}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default MapView;
