import React, { useState } from 'react';
import { Play, SquareTerminal } from 'lucide-react';
import { useWorkspaceStore } from '../store/workspaceStore';

const ExecutionTerminal = ({ token }) => {
  const [output, setOutput] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [activeTab, setActiveTab] = useState('terminal'); // 'terminal' | 'preview'
  const { files, activeFileId } = useWorkspaceStore();

  const handleRun = async () => {
    const activeFile = files.find(f => f.id === activeFileId);
    if (!activeFile) return;

    let language = 'javascript';
    if (activeFile.name.endsWith('.py')) language = 'python';
    else if (activeFile.name.endsWith('.cpp')) language = 'cpp';
    else if (activeFile.name.endsWith('.java')) language = 'java';
    else if (activeFile.name.endsWith('.html')) language = 'html';

    if (language === 'html') {
      setActiveTab('preview');
      return;
    }

    setActiveTab('terminal');

    setIsRunning(true);
    setOutput('Running...\n');

    try {
      const response = await fetch('http://localhost:5000/api/execute/run', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          language,
          code: window.getMonacoCode ? window.getMonacoCode() : activeFile.content
        })
      });

      const data = await response.json();
      
      if (data.error && !data.output) {
        setOutput(`Error:\n${data.error}`);
      } else {
        setOutput(`${data.output || ''}\n${data.error || ''}`);
      }
    } catch (error) {
      setOutput(`Failed to connect to execution engine:\n${error.message}`);
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="h-48 border-t border-border bg-[#0d1117] flex flex-col">
      <div className="flex items-center justify-between px-4 py-1.5 border-b border-[#333] bg-[#1e1e1e]">
        <div className="flex items-center gap-4 text-[13px]">
          <button 
            onClick={() => setActiveTab('terminal')}
            className={`flex items-center gap-2 font-medium pb-1 border-b-2 ${activeTab === 'terminal' ? 'text-[#e5e5e5] border-[#007fd4]' : 'text-[#858585] border-transparent hover:text-[#cccccc]'}`}
          >
            <SquareTerminal size={14} />
            Terminal
          </button>
          <button 
            onClick={() => setActiveTab('preview')}
            className={`flex items-center gap-2 font-medium pb-1 border-b-2 ${activeTab === 'preview' ? 'text-[#e5e5e5] border-[#007fd4]' : 'text-[#858585] border-transparent hover:text-[#cccccc]'}`}
          >
            <SquareTerminal size={14} />
            Live Preview
          </button>
        </div>
        <button 
          onClick={handleRun}
          disabled={isRunning || !activeFileId}
          className="flex items-center gap-1 bg-green-600 hover:bg-green-700 text-white px-3 py-1 text-sm font-medium rounded transition-colors disabled:opacity-50"
        >
          <Play size={14} />
          Run
        </button>
      </div>
      
      {activeTab === 'terminal' ? (
        <div className="flex-1 p-4 overflow-y-auto font-mono text-[13px] text-[#cccccc] whitespace-pre-wrap bg-[#1e1e1e]">
          {output || 'Output will appear here...'}
        </div>
      ) : (
        <div className="flex-1 bg-white">
          <iframe 
            title="Live Preview"
            srcDoc={files.find(f => f.id === activeFileId)?.content || '<h1>No content</h1>'}
            className="w-full h-full border-none"
            sandbox="allow-scripts"
          />
        </div>
      )}
    </div>
  );
};

export default ExecutionTerminal;
