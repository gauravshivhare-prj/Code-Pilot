import React from 'react';
import { Settings, X } from 'lucide-react';
import { useWorkspaceStore } from '../store/workspaceStore';

const SettingsModal = ({ onClose }) => {
  const theme = useWorkspaceStore((s) => s.editorSettings.theme);
  const fontSize = useWorkspaceStore((s) => s.editorSettings.fontSize);
  const wordWrap = useWorkspaceStore((s) => s.editorSettings.wordWrap);
  const tabSize = useWorkspaceStore((s) => s.editorSettings.tabSize);
  const updateEditorSettings = useWorkspaceStore((s) => s.updateEditorSettings);

  const applyToEditor = (key, value) => {
    // Update Zustand store + localStorage
    updateEditorSettings({ [key]: value });

    // Directly push to Monaco editor (bypass React rendering entirely)
    if (window.__monacoEditor && window.__monacoInstance) {
      if (key === 'theme') {
        window.__monacoInstance.editor.setTheme(value);
      } else {
        window.__monacoEditor.updateOptions({ [key]: value });
      }
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
      <div className="bg-[#252526] border border-[#333] w-full max-w-md rounded-md shadow-2xl text-[#cccccc] font-sans">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#333]">
          <div className="flex items-center gap-2 font-semibold text-white">
            <Settings size={16} />
            Editor Settings
          </div>
          <button onClick={onClose} className="hover:text-white"><X size={16} /></button>
        </div>
        
        <div className="p-4 space-y-4">
          <div className="space-y-1 flex flex-col">
            <label className="text-sm font-medium text-white">Theme</label>
            <p className="text-xs text-gray-400">Select the editor color theme.</p>
            <select
              value={theme}
              onChange={(e) => applyToEditor('theme', e.target.value)}
              className="w-full p-2 mt-2 bg-[#1e1e1e] border border-[#333] rounded text-[#cccccc] focus:border-[#007fd4] outline-none"
            >
              <option value="vs-dark">Dark (vs-dark)</option>
              <option value="light">Light</option>
              <option value="hc-black">High Contrast</option>
            </select>
          </div>

          <div className="space-y-1 flex flex-col">
            <label className="text-sm font-medium text-white">Font Size</label>
            <p className="text-xs text-gray-400">Adjust the code font size.</p>
            <select
              value={fontSize}
              onChange={(e) => applyToEditor('fontSize', parseInt(e.target.value))}
              className="w-full p-2 mt-2 bg-[#1e1e1e] border border-[#333] rounded text-[#cccccc] focus:border-[#007fd4] outline-none"
            >
              <option value="12">12</option>
              <option value="14">14</option>
              <option value="16">16</option>
              <option value="18">18</option>
              <option value="20">20</option>
            </select>
          </div>

          <div className="space-y-1 flex flex-col">
            <label className="text-sm font-medium text-white">Word Wrap</label>
            <p className="text-xs text-gray-400">Enable or disable line wrapping.</p>
            <select
              value={wordWrap}
              onChange={(e) => applyToEditor('wordWrap', e.target.value)}
              className="w-full p-2 mt-2 bg-[#1e1e1e] border border-[#333] rounded text-[#cccccc] focus:border-[#007fd4] outline-none"
            >
              <option value="on">On</option>
              <option value="off">Off</option>
            </select>
          </div>

          <div className="space-y-1 flex flex-col">
            <label className="text-sm font-medium text-white">Tab Size</label>
            <p className="text-xs text-gray-400">Number of spaces per tab.</p>
            <select
              value={tabSize}
              onChange={(e) => applyToEditor('tabSize', parseInt(e.target.value))}
              className="w-full p-2 mt-2 bg-[#1e1e1e] border border-[#333] rounded text-[#cccccc] focus:border-[#007fd4] outline-none"
            >
              <option value="2">2</option>
              <option value="4">4</option>
            </select>
          </div>
        </div>

        <div className="flex justify-end gap-2 px-4 py-3 border-t border-[#333] bg-[#1e1e1e] rounded-b-md">
          <button onClick={onClose} className="px-4 py-1.5 text-sm rounded bg-[#007fd4] text-white hover:bg-[#0060a0] transition-colors">Close</button>
        </div>
      </div>
    </div>
  );
};

export default SettingsModal;
