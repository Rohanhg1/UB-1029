import React, { useEffect, useState, useRef } from 'react';
import { saveConversation, translateText } from '../services/api';
import { saveTranscript, getAllFaces } from '../services/db';
import { emitTranscriptUpdate, onConversationSaved } from '../services/socketService';
import { Mic, MicOff, Volume2, Globe, Sparkles, AlertCircle, User } from 'lucide-react';

const TranscriptView = ({ activePerson }) => {
    const [isListening, setIsListening] = useState(false);
    const [transcript, setTranscript] = useState('');
    const [summary, setSummary] = useState('');
    const [error, setError] = useState('');
    const [isThinking, setIsThinking] = useState(false);
    const [language, setLanguage] = useState('en-US');
    const [persons, setPersons] = useState([]);
    const [selectedPerson, setSelectedPerson] = useState('Guest');
    const recognitionRef = useRef(null);

    // Update selected person when prop changes
    useEffect(() => {
        if (activePerson) {
            setSelectedPerson(activePerson);
        }
    }, [activePerson]);

    // Load Known Faces
    useEffect(() => {
        const loadPersons = async () => {
            const faces = await getAllFaces();
            setPersons(faces);
        };
        loadPersons();
    }, []);

    // Listen for conversation_saved from backend WebSocket
    useEffect(() => {
        onConversationSaved((data) => {
            // If the saved conversation is for our selected person, show the new summary
            if (data.person_id === selectedPerson || data.person_id === activePerson) {
                setSummary(data.summary);
            }
        });
    }, [selectedPerson, activePerson]);

    // Language Options
    const languages = [
        { code: 'en-US', name: 'English' },
        { code: 'hi-IN', name: 'Hindi' },
        { code: 'kn-IN', name: 'Kannada' },
    ];

    useEffect(() => {
        setupRecognition(language);
        return () => {
            if (recognitionRef.current) recognitionRef.current.abort();
        };
    }, [language, isListening]); // Restart when language or listening state changes

    const [interimTranscript, setInterimTranscript] = useState('');

    // Auto-Save Logic (Debounce 3 seconds)
    useEffect(() => {
        if (!transcript) return;

        const timeoutId = setTimeout(() => {
            console.log("Auto-saving conversation...");
            handleSaveConversation(true); // true = isAutoSave
        }, 3000);

        return () => clearTimeout(timeoutId);
    }, [transcript]);

    const setupRecognition = (langCode) => {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            setError("Speech Recognition not supported in this browser. Please use Chrome.");
            return;
        }

        // Clean up previous instance
        if (recognitionRef.current) {
            recognitionRef.current.onresult = null;
            recognitionRef.current.onerror = null;
            recognitionRef.current.onend = null;
            try {
                recognitionRef.current.abort();
            } catch (e) { }
        }

        const recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = langCode;

        recognition.onresult = (event) => {
            let final = '';
            let interim = '';
            for (let i = event.resultIndex; i < event.results.length; ++i) {
                if (event.results[i].isFinal) {
                    final += event.results[i][0].transcript + ' ';
                } else {
                    interim += event.results[i][0].transcript;
                }
            }
            if (final) {
                setTranscript(prev => prev + final);
                emitTranscriptUpdate(final, selectedPerson);
            }
            setInterimTranscript(interim);
        };

        recognition.onerror = (event) => {
            console.error("Speech Error:", event.error);
            let msg = "";
            switch (event.error) {
                case 'not-allowed': msg = "Microphone access blocked. Please enable it in browser settings."; break;
                case 'network': msg = "Network error. Speech recognition requires an internet connection."; break;
                case 'no-speech': return; // Ignore silent periods
                case 'aborted': return; // Ignore manual stops
                default: msg = `Speech error: ${event.error}`;
            }
            setError(msg);
            if (event.error === 'not-allowed') setIsListening(false);
        };

        recognition.onend = () => {
            // Restart if we are still supposed to be listening and it wasn't a manual stop
            if (isListening) {
                try {
                    recognition.start();
                } catch (e) {
                    console.error("Auto-restart failed:", e);
                }
            }
        };

        recognitionRef.current = recognition;

        if (isListening) {
            try {
                recognition.start();
            } catch (e) {
                console.error("Manual start failed:", e);
                // If it's already started, ignore. If it's a real failure, report it
                if (e.name !== 'InvalidStateError') {
                    setError("Could not start microphone. Is it used by another app?");
                }
            }
        }
    };

    const toggleListening = () => {
        setError('');
        setIsListening(prev => {
            const newState = !prev;
            if (!newState && recognitionRef.current) {
                try {
                    recognitionRef.current.stop();
                } catch (e) { }
            }
            return newState;
        });
    };

    const handleSaveConversation = async (isAutoSave = false) => {
        if (!transcript) return;
        if (!isAutoSave) setIsThinking(true);
        setError('');
        try {
            // Stop listening while saving
            if (!isAutoSave && isListening) setIsListening(false);

            // Save to Local Dexie (History)
            await saveTranscript(transcript);

            // Save to Backend SQLite + Generate Summary in selected language
            const newSummary = await saveConversation(transcript, selectedPerson, language);

            setSummary(newSummary); // Display final summary after saving

            // Clear the transcript so the user sees it saved and reset
            setTranscript('');
            setInterimTranscript('');

        } catch (e) {
            console.error("Save failed:", e);
            if (!isAutoSave) setError("Failed to save conversation. Please try again.");
        }
        if (!isAutoSave) setIsThinking(false);
    };

    const speakText = async (text) => {
        if (!text) return;
        window.speechSynthesis.cancel();

        // Pause recognition while speaking to avoid feedback loops
        const wasListening = isListening;
        if (wasListening && recognitionRef.current) {
            try {
                recognitionRef.current.stop();
            } catch (e) { }
        }

        let textToSpeak = text;
        if (language !== 'en-US') {
            textToSpeak = await translateText(text, language);
        }

        const utterance = new SpeechSynthesisUtterance(textToSpeak);
        utterance.lang = language;

        utterance.onend = () => {
            if (wasListening && recognitionRef.current) {
                try {
                    recognitionRef.current.start();
                } catch (e) { }
            }
        };

        window.speechSynthesis.speak(utterance);
    };

    return (
        <div className="flex flex-col h-full bg-white relative">

            {/* Toolbar */}
            <div className="p-4 border-b border-slate-100 flex flex-wrap gap-4 justify-between items-center bg-slate-50/50">
                <div className="flex items-center gap-2">
                    {/* Person Selector */}
                    <div className="relative">
                        <select
                            value={selectedPerson}
                            onChange={(e) => setSelectedPerson(e.target.value)}
                            className="bg-white border border-slate-200 text-slate-700 text-sm font-medium rounded-lg py-2 pl-9 pr-8 focus:ring-2 focus:ring-blue-500 focus:outline-none shadow-sm cursor-pointer appearance-none"
                        >
                            <option value="Guest">Guest</option>
                            {persons.map(p => <option key={p.id} value={p.name}>{p.name}</option>)}
                        </select>
                        <User size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    </div>

                    <div className="relative">
                        <select
                            value={language}
                            onChange={(e) => setLanguage(e.target.value)}
                            className="bg-white border border-slate-200 text-slate-700 text-sm font-medium rounded-lg py-2 pl-3 pr-8 focus:ring-2 focus:ring-blue-500 focus:outline-none shadow-sm cursor-pointer"
                        >
                            {languages.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}
                        </select>
                        <Globe size={14} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    </div>

                    <button
                        onClick={toggleListening}
                        className={`flex items-center gap-2 px-4 py-2 rounded-lg font-semibold text-sm transition-all ${isListening ? 'bg-red-50 text-red-500 ring-1 ring-red-200' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                    >
                        {isListening ? <Mic size={16} /> : <MicOff size={16} />}
                        {isListening ? 'Listening...' : 'Mic Off'}
                    </button>
                </div>

                <button
                    onClick={handleSaveConversation}
                    disabled={!transcript || isThinking}
                    className="flex items-center gap-2 px-5 py-2 bg-gradient-to-r from-green-600 to-emerald-600 text-white rounded-lg font-bold text-sm shadow-md shadow-green-100 hover:shadow-green-200 disabled:opacity-50 disabled:shadow-none transition-all active:scale-95 ml-auto"
                >
                    {isThinking ? <div className="w-4 h-4 border-2 border-white/50 border-t-white rounded-full animate-spin" /> : <Sparkles size={16} />}
                    End & Save
                </button>
            </div>

            {/* Error Banner */}
            {error && (
                <div className="bg-amber-50 px-4 py-2 flex items-center gap-2 text-xs font-medium text-amber-700 border-b border-amber-100 animate-in slide-in-from-top-2">
                    <AlertCircle size={14} />
                    {error}
                </div>
            )}

            {/* Content Split */}
            <div className="flex-1 flex flex-col md:flex-row divide-y md:divide-y-0 md:divide-x divide-slate-100 overflow-hidden">

                {/* Live Transcript Pane */}
                <div className="flex-1 flex flex-col p-6 overflow-hidden bg-slate-50/30">
                    <div className="flex justify-between items-center mb-4">
                        <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
                            Live Conversation
                            <span className="ml-2 bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded text-[10px]">
                                {languages.find(l => l.code === language)?.name} Mode
                            </span>
                        </label>
                        {transcript && <button onClick={() => speakText(transcript)} className="text-slate-400 hover:text-blue-600"><Volume2 size={16} /></button>}
                    </div>
                    <div className="flex-1 overflow-y-auto custom-scrollbar">
                        {transcript || interimTranscript ? (
                            <p className="text-lg text-slate-700 leading-relaxed font-normal whitespace-pre-wrap">
                                {transcript}
                                <span className="text-slate-400 italic">{interimTranscript}</span>
                            </p>
                        ) : (
                            <p className="text-slate-400 italic text-center mt-10">
                                Start speaking to see the transcript here.<br />
                                <span className="text-xs opacity-70">Make sure microphone permissions are allowed.</span>
                            </p>
                        )}
                    </div>
                </div>

                {/* Summary Pane */}
                <div className="flex-1 flex flex-col p-6 overflow-hidden bg-indigo-50/30">
                    <div className="flex justify-between items-center mb-4">
                        <label className="text-xs font-bold uppercase tracking-wider text-indigo-400">AI Summary</label>
                        {summary && <button onClick={() => speakText(summary)} className="text-indigo-400 hover:text-indigo-600"><Volume2 size={16} /></button>}
                    </div>
                    <div className="flex-1 overflow-y-auto custom-scrollbar">
                        {summary ? (
                            <div className="bg-white p-4 rounded-xl shadow-sm border border-indigo-100">
                                <p className="text-lg font-medium text-slate-800 leading-relaxed font-sans">{summary}</p>
                            </div>
                        ) : (
                            <div className="h-full flex flex-col items-center justify-center text-center p-4">
                                <div className="w-12 h-12 bg-indigo-100 rounded-full flex items-center justify-center mb-3 text-indigo-400">
                                    <Sparkles size={24} />
                                </div>
                                <p className="text-indigo-900/40 text-sm font-medium">Click "Summarize" to generate a simple overview.</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default TranscriptView;
