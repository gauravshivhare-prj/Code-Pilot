import React, { useState } from 'react';
import { Settings, X } from 'lucide-react';

const SettingsModal = ({ onClose }) => {
  // Store API key locally in localStorage for now
  const [apiKey, setApiKey] = useState(localStorage.getItem('gemini_api_key') || '');

  const handleSave = () => {
    localStorage.setItem('gemini_api_key', apiKey);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
      <div className="bg-[#252526] border border-[#333] w-full max-w-md rounded-md shadow-2xl text-[#cccccc] font-sans">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#333]">
          <div className="flex items-center gap-2 font-semibold text-white">
            <Settings size={16} />
            Settings
          </div>
          <button onClick={onClose} className="hover:text-white"><X size={16} /></button>
        </div>
        
        <div className="p-4 space-y-4">
          <div className="space-y-1">
            <label className="text-sm font-medium text-white">Gemini API Key</label>
            <p className="text-xs text-gray-400">Provide your Google Gemini API Key for AI features.</p>
            <input 
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="AIzaSy..."
              className="w-full p-2 mt-2 bg-[#1e1e1e] border border-[#333] rounded text-[#cccccc] focus:border-[#007fd4] outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 px-4 py-3 border-t border-[#333] bg-[#1e1e1e] rounded-b-md">
          <button onClick={onClose} className="px-4 py-1.5 text-sm rounded border border-[#333] hover:bg-[#333] transition-colors">Cancel</button>
          <button onClick={handleSave} className="px-4 py-1.5 text-sm rounded bg-[#007fd4] text-white hover:bg-[#0060a0] transition-colors">Save</button>
        </div>
      </div>
    </div>
  );
};

export default SettingsModal;
