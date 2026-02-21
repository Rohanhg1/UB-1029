import React, { useState, useEffect } from 'react';
import CameraView from './components/CameraView';
import TranscriptView from './components/TranscriptView';
import MapView from './components/MapView';
import RegistrationModal from './components/RegistrationModal';
import PhotoUploader from './components/PhotoUploader';
import FlowyCarousel from './components/FlowyCarousel';
import { Settings, Map as MapIcon, User, Bell, Maximize2, Minimize2, ImagePlus } from 'lucide-react';
import { getPatientData } from './services/db';
import { checkBackendHealth } from './services/api';

function App() {
  const [patient, setPatient] = useState(null);
  const [showRegistration, setShowRegistration] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [showUploader, setShowUploader] = useState(false);
  const [activeMemories, setActiveMemories] = useState({ person: null, photos: null });
  const [isCameraMaximized, setIsCameraMaximized] = useState(false);
  const [backendConnected, setBackendConnected] = useState(false);
  const [detectedPerson, setDetectedPerson] = useState('Guest');

  useEffect(() => {
    checkRegistration();
    verifyBackend();
  }, []);

  const verifyBackend = async () => {
    const isConnected = await checkBackendHealth();
    setBackendConnected(isConnected);
  };

  const checkRegistration = async () => {
    const data = await getPatientData();
    if (!data) setShowRegistration(true);
    else setPatient(data);
  };

  const openMemoryLane = async () => {
    try {
      const BACKEND_URL = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' ? 'http://127.0.0.1:5000' : 'http://10.174.9.149:5000';
      const res = await fetch(`${BACKEND_URL}/api/photos`);
      const data = await res.json();
      if (data && data.length > 0) {
        setActiveMemories({ person: "Everyone", photos: data });
      } else {
        alert("No memories uploaded yet. Use 'Add Memory' to upload some!");
      }
    } catch (err) {
      console.error("Failed to load memory lane:", err);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-800 flex flex-col overflow-hidden">

      {/* Header */}
      <header className="bg-white px-6 py-4 shadow-sm z-20 flex justify-between items-center">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-blue-600 rounded-lg flex items-center justify-center text-white font-bold text-lg shadow-blue-200 shadow-md">
            {patient ? patient.name.charAt(0) : 'G'}
          </div>
          <div>
            <h1 className="font-bold text-lg leading-tight text-slate-900">
              {patient ? `Hi, ${patient.name}` : 'AI Guardian'}
            </h1>
            <div className="flex gap-3">
              <p className="text-xs font-medium text-green-600 flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                Safe Zone Active
              </p>
              <p className={`text-xs font-medium flex items-center gap-1 ${backendConnected ? 'text-blue-600' : 'text-red-600'}`}>
                <span className={`w-2 h-2 rounded-full ${backendConnected ? 'bg-blue-500' : 'bg-red-500'}`} />
                {backendConnected ? 'Brain Online' : 'Brain Offline'}
              </p>
            </div>
          </div>
        </div>
        <div className="flex gap-2 relative">
          <button onClick={openMemoryLane} className="p-2 text-slate-500 hover:bg-slate-100 items-center flex gap-2 rounded-lg transition-colors font-medium text-sm" title="Memory Lane">
            <span className="text-xl">✨</span>
            <span className="hidden md:inline">Memory Lane</span>
          </button>

          <div className="w-px h-8 bg-slate-200 self-center mx-1"></div>

          <button onClick={() => setShowUploader(!showUploader)} className="p-2 text-slate-500 hover:bg-slate-100 items-center flex gap-2 rounded-lg transition-colors font-medium text-sm" title="Add Memory">
            <ImagePlus size={20} />
            <span className="hidden md:inline">Add Memory</span>
          </button>

          {showUploader && (
            <div className="absolute right-0 top-14 z-50">
              <PhotoUploader />
            </div>
          )}

          <div className="w-px h-8 bg-slate-200 self-center mx-1"></div>


          <button onClick={() => setShowRegistration(true)} className="p-2 text-slate-500 hover:bg-slate-100 rounded-lg transition-colors" title="Settings">
            <Settings size={24} />
          </button>
        </div>
      </header>

      {/* Main Grid Layout */}
      <main className="flex-1 p-4 md:p-6 grid grid-cols-1 lg:grid-cols-2 gap-6 overflow-y-auto">

        {/* Left Column: Camera */}
        <div className={`relative transition-all duration-500 ease-in-out ${isCameraMaximized ? 'fixed inset-0 z-50 bg-black p-0 m-0 w-full h-full' : 'w-full h-[50vh] lg:h-auto min-h-[400px] bg-black rounded-3xl shadow-xl overflow-hidden'}`}>
          <CameraView
            onAddFace={() => setShowRegistration(true)}
            onPersonDetected={(name) => setDetectedPerson(name)}
            onShowMemories={(person, photos) => setActiveMemories({ person, photos })}
          />

          {/* Maximize/Minimize Button */}
          <button
            onClick={() => setIsCameraMaximized(!isCameraMaximized)}
            className="absolute top-4 right-4 p-2 bg-black/40 text-white rounded-full hover:bg-black/60 transition-colors backdrop-blur-sm z-50"
          >
            {isCameraMaximized ? <Minimize2 size={24} /> : <Maximize2 size={24} />}
          </button>

          {/* Hint text if minimized */}
          {!isCameraMaximized && (
            <div className="absolute bottom-4 left-0 right-0 text-center pointer-events-none">
              <p className="text-white/70 text-xs text-shadow">AI Vision Active</p>
            </div>
          )}
        </div>

        {/* Right Column: Transcript & Map */}
        <div className="flex flex-col gap-6 h-full overflow-hidden">
          {activeMemories.photos ? (
            <div className="flex-1 min-h-[400px] bg-black rounded-3xl shadow-sm border border-slate-800 overflow-hidden flex flex-col relative">
              <div className="absolute top-0 left-0 right-0 z-50 p-4 bg-gradient-to-b from-black/80 to-transparent flex justify-between items-center text-white">
                <h2 className="font-bold text-lg drop-shadow-md">✨ Memories of {activeMemories.person}</h2>
                <button onClick={() => setActiveMemories({ person: null, photos: null })} className="bg-white/20 hover:bg-white/30 backdrop-blur-md px-3 py-1 rounded-full text-sm font-bold transition-colors">✕ Close</button>
              </div>
              <div className="w-full h-full relative">
                <FlowyCarousel photos={activeMemories.photos} />
              </div>
            </div>
          ) : (
            <>
              {/* Transcript Pane */}
              <div className="flex-[1.2] min-h-[350px] bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden flex flex-col relative">
                <TranscriptView activePerson={detectedPerson} />
              </div>

              {/* Map Pane - Fastly Visible! */}
              <div className="flex-1 min-h-[350px] bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden flex flex-col relative">
                <div className="p-3 border-b flex justify-between items-center bg-slate-50/50">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                    <MapIcon size={14} className="text-blue-500" /> Patient Location & Safety
                  </h2>
                </div>
                <div className="flex-1 relative">
                  <MapView />
                </div>
              </div>
            </>
          )}
        </div>

      </main>

      {/* Modals */}
      {showRegistration && (
        <RegistrationModal
          onClose={() => { setShowRegistration(false); checkRegistration(); }}
          existingData={patient}
        />
      )}

    </div>
  );
}

export default App;
