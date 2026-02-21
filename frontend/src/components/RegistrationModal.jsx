import React, { useState, useRef, useEffect } from 'react';
import { savePatientData, addFace, resetDatabase } from '../services/db';
import { detectFaces } from '../services/faceService';
import { X, Camera, Save, Trash2, AlertTriangle } from 'lucide-react';

const RegistrationModal = ({ onClose, existingData }) => {
    const [step, setStep] = useState(existingData ? 'menu' : 'patient');
    const [formData, setFormData] = useState({
        name: existingData?.name || '',
        age: existingData?.age || '',
        language: existingData?.language || 'English',
        emergencyContact: existingData?.emergencyContact || '',
        safeRadius: existingData?.safeRadius || 500,
    });

    const videoRef = useRef(null);
    const [faceName, setFaceName] = useState('');
    const [relationship, setRelationship] = useState('');
    const [capturedDescriptor, setCapturedDescriptor] = useState(null);
    const [previewImage, setPreviewImage] = useState(null);
    const [isDetecting, setIsDetecting] = useState(false);
    const [showConfirmReset, setShowConfirmReset] = useState(false);

    useEffect(() => {
        if (step === 'add-face') {
            startCamera();
        } else {
            stopCamera();
        }
        return () => stopCamera();
    }, [step]);

    const startCamera = async () => {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ video: true });
            if (videoRef.current) videoRef.current.srcObject = stream;
        } catch (e) {
            console.error("Camera error", e);
        }
    };

    const stopCamera = () => {
        if (videoRef.current && videoRef.current.srcObject) {
            videoRef.current.srcObject.getTracks().forEach(t => t.stop());
        }
    };

    const handlecapture = async () => {
        if (!videoRef.current) return;
        setIsDetecting(true);
        try {
            // Increase delay slightly to let auto-white-balance settle?
            // Detect face
            const detections = await detectFaces(videoRef.current);
            if (detections && detections.length > 0) {
                // Get largest face
                const bestFace = detections.sort((a, b) => (b.detection.box.width * b.detection.box.height) - (a.detection.box.width * a.detection.box.height))[0];

                if (bestFace.descriptor) {
                    setCapturedDescriptor(bestFace.descriptor); // Pass raw Float32Array, DB service ensures storage safety

                    const canvas = document.createElement('canvas');
                    canvas.width = videoRef.current.videoWidth;
                    canvas.height = videoRef.current.videoHeight;
                    canvas.getContext('2d').drawImage(videoRef.current, 0, 0);
                    setPreviewImage(canvas.toDataURL());
                }
            } else {
                alert("No face detected. Please ensure good lighting and look straight at the camera.");
            }
        } catch (e) {
            console.error(e);
            alert("Detection failed.");
        }
        setIsDetecting(false);
    };

    const savePatient = async () => {
        if (!formData.name) return alert("Name is required");
        await savePatientData(formData);
        if (existingData) onClose();
        else setStep('menu');
    };

    const saveNewFace = async () => {
        if (!faceName || !relationship || !capturedDescriptor) return alert("All fields required");
        try {
            await addFace({
                name: faceName,
                relationship,
                embedding: capturedDescriptor,
                notes: '',
                lastSummary: ''
            });
            alert("Face added successfully! The app will now recognize this person.");
            setStep('menu');
            setCapturedDescriptor(null);
            setPreviewImage(null);
            setFaceName('');
            setRelationship('');
        } catch (e) {
            alert(e.message);
        }
    };

    const handleReset = async () => {
        if (confirm("Are you sure? This will delete ALL data (faces, patient profile, transcripts) and refresh the app.")) {
            await resetDatabase();
        }
    };

    return (
        <div className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
            <div className="bg-white w-full max-w-lg rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
                <div className="p-5 bg-white border-b border-slate-100 flex justify-between items-center">
                    <h2 className="text-xl font-bold text-slate-800">
                        {step === 'patient' ? 'Profile Setup' : step === 'add-face' ? 'Add Personal Connection' : 'Settings'}
                    </h2>
                    {existingData && (
                        <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-full transition-colors text-slate-500">
                            <X size={20} />
                        </button>
                    )}
                </div>

                <div className="p-6 overflow-y-auto flex-1 custom-scrollbar">
                    {step === 'patient' && (
                        <div className="space-y-5">
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">Patient Name</label>
                                <input className="input-field" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} placeholder="Full Name" />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">Age</label>
                                <input type="number" className="input-field" value={formData.age} onChange={e => setFormData({ ...formData, age: e.target.value })} placeholder="Age" />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">Preferred Language</label>
                                <select className="input-field cursor-pointer" value={formData.language} onChange={e => setFormData({ ...formData, language: e.target.value })}>
                                    <option value="English">English</option>
                                    <option value="Hindi">Hindi</option>
                                    <option value="Kannada">Kannada</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">Emergency Contact</label>
                                <input className="input-field" value={formData.emergencyContact} onChange={e => setFormData({ ...formData, emergencyContact: e.target.value })} placeholder="Phone Number" />
                            </div>
                            <button className="w-full py-4 mt-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold shadow-lg shadow-blue-200 transition-all active:scale-95" onClick={savePatient}>
                                Save Profile
                            </button>
                        </div>
                    )}

                    {step === 'menu' && (
                        <div className="space-y-4">
                            <button className="w-full py-4 bg-white border-2 border-slate-200 hover:border-blue-500 hover:bg-blue-50 text-slate-700 font-semibold rounded-xl transition-all flex items-center justify-center gap-2" onClick={() => setStep('patient')}>
                                <span>Edit Patient Profile</span>
                            </button>
                            <button className="w-full py-4 bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-bold rounded-xl shadow-lg shadow-blue-200 hover:shadow-blue-300 transition-all active:scale-95 flex items-center justify-center gap-2" onClick={() => setStep('add-face')}>
                                <Camera size={20} />
                                <span>Register New Face</span>
                            </button>

                            <hr className="border-slate-100 my-2" />

                            <button className="w-full py-3 bg-red-50 text-red-600 hover:bg-red-100 rounded-xl font-medium transition-colors flex items-center justify-center gap-2" onClick={handleReset}>
                                <Trash2 size={18} />
                                <span>Reset All Data</span>
                            </button>
                        </div>
                    )}

                    {step === 'add-face' && (
                        <div className="space-y-4">
                            <div className="bg-blue-50 p-3 rounded-lg flex gap-3 items-start">
                                <AlertTriangle className="text-blue-500 shrink-0 mt-0.5" size={16} />
                                <p className="text-xs text-blue-700">
                                    For best results: Remove glasses, ensure face is well-lit, and look closely at the camera.
                                </p>
                            </div>

                            <div className="relative bg-black rounded-xl overflow-hidden aspect-video shadow-md border border-slate-200">
                                {!previewImage ? (
                                    <video ref={videoRef} autoPlay muted className="w-full h-full object-cover" />
                                ) : (
                                    <img src={previewImage} alt="Preview" className="w-full h-full object-cover" />
                                )}
                            </div>

                            {!capturedDescriptor ? (
                                <button className="w-full py-3 bg-slate-800 text-white font-semibold rounded-xl hover:bg-slate-900 transition-colors flex items-center justify-center gap-2" onClick={handlecapture} disabled={isDetecting}>
                                    <Camera size={18} />
                                    {isDetecting ? 'Scanning...' : 'Capture Face'}
                                </button>
                            ) : (
                                <button className="w-full py-2 text-slate-500 hover:text-slate-800 font-medium text-sm" onClick={() => { setCapturedDescriptor(null); setPreviewImage(null); }}>
                                    Retake Photo
                                </button>
                            )}

                            {capturedDescriptor && (
                                <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2">
                                    <div>
                                        <label className="block text-sm font-medium text-slate-700 mb-1">Name</label>
                                        <input className="input-field" value={faceName} onChange={e => setFaceName(e.target.value)} placeholder="e.g. John Doe" />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-slate-700 mb-1">Relationship</label>
                                        <input className="input-field" value={relationship} onChange={e => setRelationship(e.target.value)} placeholder="e.g. Son, Daughter" />
                                    </div>
                                </div>
                            )}

                            <div className="flex gap-3 pt-2">
                                <button className="flex-1 py-3 text-slate-600 font-semibold hover:bg-slate-100 rounded-xl transition-colors" onClick={() => setStep('menu')}>Cancel</button>
                                <button className="flex-1 py-3 bg-blue-600 text-white font-bold rounded-xl shadow-lg shadow-blue-200 disabled:opacity-50 disabled:shadow-none transition-all active:scale-95" onClick={saveNewFace} disabled={!capturedDescriptor || !faceName || !relationship}>
                                    Save
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default RegistrationModal;
