import React, { useState } from 'react';

// Backend URL — auto-detects PC vs phone
const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
const BACKEND_URL = isLocalhost ? 'http://127.0.0.1:5000' : 'http://10.174.9.149:5000';

const PhotoUploader = () => {
    const [file, setFile] = useState(null);
    const [description, setDescription] = useState('');
    const [date, setDate] = useState('');
    const [tags, setTags] = useState('');
    const [status, setStatus] = useState('');

    const handleUpload = async (e) => {
        e.preventDefault();
        if (!file) return;

        setStatus('Uploading...');
        const formData = new FormData();
        formData.append('photo', file);
        formData.append('description', description);
        formData.append('date', date);
        formData.append('tags', tags);

        try {
            const response = await fetch(`${BACKEND_URL}/api/upload`, {
                method: 'POST',
                body: formData,
            });

            if (response.ok) {
                setStatus('Upload successful! ✅');
                setFile(null); setDescription(''); setDate(''); setTags('');
            } else {
                setStatus('Upload failed. ❌');
                console.error('Upload error:', await response.text());
            }
        } catch (error) {
            console.error('Upload exception:', error);
            setStatus('Error uploading photo.');
        }
    };

    return (
        <div className="p-5 bg-white/95 backdrop-blur-xl rounded-2xl shadow-[0_10px_40px_rgba(0,0,0,0.15)] border border-white/40 max-w-sm w-full">
            <h2 className="text-xl font-bold text-slate-800 mb-4 flex items-center gap-2">📸 Add a Memory</h2>
            <form onSubmit={handleUpload} className="flex flex-col gap-3">
                <input
                    type="file" accept="image/*" onChange={(e) => setFile(e.target.files[0])}
                    className="file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-xs file:font-bold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 text-sm text-slate-600 w-full"
                    required
                />
                <input
                    type="text" placeholder="Date (e.g., Summer 1995)" value={date} onChange={(e) => setDate(e.target.value)}
                    className="px-3 py-2 text-sm border border-slate-200 bg-slate-50/50 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
                />
                <textarea
                    placeholder="Description (e.g., Family picnic at the park)" value={description} onChange={(e) => setDescription(e.target.value)}
                    className="px-3 py-2 text-sm border border-slate-200 bg-slate-50/50 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 h-20 resize-none transition-shadow"
                />
                <input
                    type="text" placeholder="Tags (e.g., Yeshas, Alice)" value={tags} onChange={(e) => setTags(e.target.value)}
                    className="px-3 py-2 text-sm border border-slate-200 bg-slate-50/50 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
                />
                <button type="submit" className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-sm font-bold py-2.5 px-4 rounded-xl shadow-md hover:shadow-lg hover:from-blue-700 hover:to-indigo-700 transition-all mt-1">
                    Upload Memory
                </button>
            </form>
            {status && <p className={`mt-3 text-xs text-center font-bold ${status.includes('failed') || status.includes('Error') ? 'text-red-500' : 'text-emerald-500'}`}>{status}</p>}
        </div>
    );
};

export default PhotoUploader;
