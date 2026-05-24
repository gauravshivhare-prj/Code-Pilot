import React, { useState, useEffect, useRef } from 'react';
import { Play, SquareTerminal } from 'lucide-react';
import { useWorkspaceStore } from '../store/workspaceStore';
import { io } from 'socket.io-client';
import { Terminal } from 'xterm';
import { FitAddon } from 'xterm-addon-fit';
import 'xterm/css/xterm.css';

const ExecutionTerminal = ({ token, roomId }) => {
  const [activeTab, setActiveTab] = useState('terminal'); // 'terminal' | 'preview'
  const { files, activeFileId } = useWorkspaceStore();
  const terminalRef = useRef(null);
  const xtermRef = useRef(null);
  const socketRef = useRef(null);
  const fitAddonRef = useRef(null);

  useEffect(() => {
    // Only initialize if terminal tab is active and we have a ref
    if (activeTab !== 'terminal' || !terminalRef.current || xtermRef.current) return;

    const term = new Terminal({
      theme: { background: '#1e1e1e', foreground: '#cccccc' },
      fontFamily: 'Consolas, "Courier New", monospace',
      fontSize: 13,
      cursorBlink: true
    });
    
    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    
    term.open(terminalRef.current);
    fitAddon.fit();
    
    xtermRef.current = term;
    fitAddonRef.current = fitAddon;

    const socket = io('http://localhost:5000/terminal', {
      auth: { token },
      query: { roomId }
    });
    socketRef.current = socket;

    socket.on('output', (data) => {
      term.write(data);
    });

    term.onData((data) => {
      socket.emit('input', data);
    });

    const handleResize = () => {
      if (fitAddonRef.current && xtermRef.current) {
        fitAddonRef.current.fit();
        socket.emit('resize', {
          cols: xtermRef.current.cols,
          rows: xtermRef.current.rows
        });
      }
    };

    window.addEventListener('resize', handleResize);
    
    // Initial resize
    setTimeout(handleResize, 100);

    return () => {
      window.removeEventListener('resize', handleResize);
      socket.disconnect();
      term.dispose();
      xtermRef.current = null;
      socketRef.current = null;
    };
  }, [activeTab, token]);

  const handleRun = async () => {
    const activeFile = files.find(f => f.id === activeFileId);
    if (!activeFile) return;

    if (activeFile.name.endsWith('.html')) {
      setActiveTab('preview');
      return;
    }

    setActiveTab('terminal');
    
    // Send command to terminal based on language
    if (socketRef.current) {
      let cmd = '';
      const name = activeFile.name;
      const noExt = name.substring(0, name.lastIndexOf('.'));
      
      if (name.endsWith('.js')) cmd = `node ${name}\r`;
      else if (name.endsWith('.py')) cmd = `python ${name}\r`;
      else if (name.endsWith('.java')) cmd = `javac ${name} && java ${noExt}\r`;
      else if (name.endsWith('.cpp')) cmd = `g++ ${name} -o ${noExt} && ./${noExt}\r`;
      else if (name.endsWith('.c')) cmd = `gcc ${name} -o ${noExt} && ./${noExt}\r`;
      else if (name.endsWith('.go')) cmd = `go run ${name}\r`;
      else if (name.endsWith('.rb')) cmd = `ruby ${name}\r`;
      else if (name.endsWith('.rs')) cmd = `rustc ${name} && ./${noExt}\r`;
      else if (name.endsWith('.sql')) cmd = `sqlite3 temp.db < ${name}\r`;
      else if (name.endsWith('.sh')) cmd = `bash ${name}\r`;
      
      if (cmd) {
        socketRef.current.emit('input', cmd);
      } else {
        // Fallback for unknown types or monolithic projects
        socketRef.current.emit('input', `echo "Running ${name}... Note: For large frameworks (Springboot, Next.js), please type 'npm run dev' or 'mvn spring-boot:run' directly in the terminal."\r`);
      }
    }
  };

  return (
    <div className="h-64 border-t border-border bg-[#0d1117] flex flex-col">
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
          disabled={!activeFileId}
          className="flex items-center gap-1 bg-[#007fd4] hover:bg-[#006bb3] text-white px-3 py-1 text-sm font-medium rounded transition-colors disabled:opacity-50"
          title="Run active file (Note: files must be saved to disk first)"
        >
          <Play size={14} />
          Run File
        </button>
      </div>
      
      {activeTab === 'terminal' ? (
        <div className="flex-1 overflow-hidden bg-[#1e1e1e] p-2" ref={terminalRef}>
        </div>
      ) : (
        <div className="flex-1 bg-white relative">
          {files.find(f => f.id === activeFileId)?.name.endsWith('.html') ? (
             <iframe 
               title="Live Preview"
               srcDoc={files.find(f => f.id === activeFileId)?.content || '<h1>No content</h1>'}
               className="w-full h-full border-none"
               sandbox="allow-scripts"
             />
          ) : (
             <div className="flex items-center justify-center h-full text-gray-500">
               Preview is only available for HTML files. Use Terminal for React/Next.js projects (e.g. localhost:3000).
             </div>
          )}
        </div>
      )}
    </div>
  );
};

export default ExecutionTerminal;
