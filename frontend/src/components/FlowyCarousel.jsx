import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

// Backend URL — auto-detects PC vs phone
const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
const BACKEND_URL = isLocalhost ? 'http://127.0.0.1:5000' : 'http://10.174.9.149:5000';

const FlowyCarousel = ({ photos = [] }) => {
    const [currentIndex, setCurrentIndex] = useState(0);

    useEffect(() => {
        if (photos.length === 0) return;

        const currentPhoto = photos[currentIndex];
        // Build spoken string
        const textToSpeak = `${currentPhoto.date ? currentPhoto.date + '. ' : ''}${currentPhoto.description || ''}`;

        if (!textToSpeak.trim()) {
            // Auto-advance if no text to speak
            const timer = setTimeout(() => setCurrentIndex((prev) => (prev + 1) % photos.length), 5000);
            return () => clearTimeout(timer);
        }

        const utterance = new SpeechSynthesisUtterance(textToSpeak);
        utterance.rate = 0.85; // Slow, calming, nostalgic voice rate

        utterance.onend = () => {
            // 3-second delay after speech ends before sliding to next photo
            setTimeout(() => {
                setCurrentIndex((prev) => (prev + 1) % photos.length);
            }, 3000);
        };

        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utterance);

        return () => window.speechSynthesis.cancel();
    }, [currentIndex, photos]);

    if (photos.length === 0) return null;

    const photo = photos[currentIndex];

    return (
        <div className="relative w-full aspect-[4/3] bg-black/90 rounded-3xl overflow-hidden shadow-2xl flex items-center justify-center border border-white/20">
            <AnimatePresence mode="wait">
                <motion.div
                    key={photo.id}
                    initial={{ opacity: 0, filter: "blur(15px)", scale: 1.05 }}
                    animate={{ opacity: 1, filter: "blur(0px)", scale: 1 }}
                    exit={{ opacity: 0, filter: "blur(15px)", scale: 0.95 }}
                    transition={{ duration: 1.8, ease: "easeInOut" }}
                    className="absolute inset-0 flex flex-col items-center justify-center bg-black"
                >
                    <img
                        src={`${BACKEND_URL}${photo.filepath}`}
                        alt="Memory"
                        className="w-full h-full object-cover opacity-85"
                        onError={(e) => { console.error('Image load error', e.target.src); e.target.style.display = 'none'; }}
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/80 to-transparent p-8 md:p-12 text-center">
                        {photo.date && (
                            <h3 className="text-2xl md:text-3xl font-serif text-white mb-4 tracking-wide drop-shadow-lg opacity-90">{photo.date}</h3>
                        )}
                        {photo.description && (
                            <p className="text-lg md:text-xl inline-block text-white/95 px-6 py-3 rounded-2xl backdrop-blur-md bg-white/10 border border-white/20 shadow-xl max-w-2xl leading-relaxed">
                                {photo.description}
                            </p>
                        )}
                    </div>
                </motion.div>
            </AnimatePresence>
        </div>
    );
};

export default FlowyCarousel;
