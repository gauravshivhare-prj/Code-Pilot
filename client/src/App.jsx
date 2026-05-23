import './App.css';
import CollaborativeEditor from './components/CollaborativeEditor';
import AIChat from './components/AIChat';
import AuthModal from './components/AuthModal';
import UserProfilePopover from './components/UserProfilePopover';
import SettingsModal from './components/SettingsModal';
import FileExplorer from './components/FileExplorer';
import ExecutionTerminal from './components/ExecutionTerminal';
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { useState, useEffect, useRef } from 'react';
import { useWorkspaceStore } from './store/workspaceStore';
import { buildPreviewHtml } from './utils/previewBuilder';
import { File, X, Share2, UserCircle, Files, Users, PlaySquare, Bot, Upload, FolderPlus, FilePlus, Play, Loader2, ExternalLink } from 'lucide-react';

function App() {
  const { files, activeFileId, openTabs, setActiveFile, closeTab, connectSync } = useWorkspaceStore();
  const [user, setUser] = useState(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [isInitializing, setIsInitializing] = useState(true);
  const [activeActivity, setActiveActivity] = useState('files');
  const [showTerminal, setShowTerminal] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [collaborators, setCollaborators] = useState([]);
  const [workspaceOwnerId, setWorkspaceOwnerId] = useState(null);
  const [showAiChat, setShowAiChat] = useState(false);

  // Focus trap ref for AI Chat shortcut
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Ctrl+L or Cmd+L to toggle AI chat
      if ((e.ctrlKey || e.metaKey) && e.key === 'l') {
        e.preventDefault();
        setShowAiChat(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
  const [isRunning, setIsRunning] = useState(false);
  const [runOutput, setRunOutput] = useState('');
  
  // Navbar Dropdowns
  const [activeMenu, setActiveMenu] = useState(null);

  // Require Auth Wrapper
  const requireAuth = (action) => {
    if (!user) {
      toast.error('Please sign in first to perform this action.');
      setShowAuthModal(true);
      return;
    }
    action();
  };

  // Determine the collaborative room prefix based on the URL
  const [roomPrefix, setRoomPrefix] = useState('');
  useEffect(() => {
    let url = new URL(window.location.href);
    let roomId = url.searchParams.get('room');
    if (!roomId) {
      roomId = Math.random().toString(36).substring(2, 9);
      url.searchParams.set('room', roomId);
      window.history.replaceState({}, '', url);
    }
    setRoomPrefix(roomId);
  }, []);

  useEffect(() => {
    const checkAuth = async () => {
      try {
        const res = await fetch('http://localhost:5000/api/auth/refresh', {
          method: 'POST',
          credentials: 'include'
        });
        if (res.ok) {
          const data = await res.json();
          setUser(data);
        }
      } catch (err) {
        console.error('Silent refresh failed:', err);
      } finally {
        setIsInitializing(false);
      }
    };
    checkAuth();
  }, []);

  // Connect to Yjs once user is authenticated and room is ready
  useEffect(() => {
    if (user && user.token && roomPrefix) {
      connectSync(user.token, roomPrefix);
      
      // Fetch workspace info
      fetch(`http://localhost:5000/api/workspaces/room/${roomPrefix}`, {
        headers: { 'Authorization': `Bearer ${user.token}` }
      })
      .then(res => res.json())
      .then(data => {
        if (data && data.owner) {
          // owner can be a populated object or just an ID string
          const ownerId = typeof data.owner === 'object' ? data.owner._id : data.owner;
          setWorkspaceOwnerId(ownerId);
        }
      })
      .catch(err => console.error("Failed to fetch workspace info", err));
    }
  }, [user, connectSync, roomPrefix]);

  const { provider } = useWorkspaceStore();
  
  useEffect(() => {
    if (provider && user) {
      // Broadcast our presence to others
      provider.awareness.setLocalStateField('user', {
        userId: user._id,
        name: user.username,
        color: user.color || '#007fd4'
      });

      const updateCollaborators = () => {
        const states = Array.from(provider.awareness.getStates().values());
        const users = states.map(s => s.user).filter(Boolean);
        // Remove duplicates if same user has multiple tabs open
        const uniqueUsers = Array.from(new Map(users.map(u => [u.name, u])).values());
        setCollaborators(uniqueUsers);
      };
      provider.awareness.on('change', updateCollaborators);
      updateCollaborators();
      return () => provider.awareness.off('change', updateCollaborators);
    }
  }, [provider, user]);

  const handleShare = () => {
    requireAuth(() => {
      let url = new URL(window.location.href);
      if (!url.searchParams.get('room')) {
        url.searchParams.set('room', roomPrefix);
        window.history.replaceState({}, '', url);
      }
      navigator.clipboard.writeText(url.toString());
      toast.success("Collaboration link copied to clipboard!");
    });
  };

  const handleLogout = async () => {
    try {
      await fetch('http://localhost:5000/api/auth/logout', { method: 'POST', credentials: 'include' });
      setUser(null);
      toast.success('Logged out successfully');
    } catch (err) {
      toast.error('Logout failed');
      console.error('Logout failed:', err);
    }
  };

  const handleKickUser = async (targetUserId, targetUserName) => {
    try {
      const res = await fetch(`http://localhost:5000/api/workspaces/room/${roomPrefix}/kick`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${user.token}`
        },
        body: JSON.stringify({ targetUserId })
      });
      if (res.ok) {
        toast.success(`Removed ${targetUserName} from the workspace`);
      } else {
        const err = await res.json();
        toast.error(err.error || 'Failed to remove user');
      }
    } catch (err) {
      console.error(err);
      toast.error('Failed to communicate with server');
    }
  };

  const handleRun = async () => {
    const activeFile = files.find(f => f.id === activeFileId);
    if (!activeFile || !user) {
      toast.error('Please open a file first and sign in.');
      return;
    }

    let language = 'javascript';
    if (activeFile.name.endsWith('.py')) language = 'python';
    else if (activeFile.name.endsWith('.cpp')) language = 'cpp';
    else if (activeFile.name.endsWith('.java')) language = 'java';
    else if (activeFile.name.endsWith('.html')) {
      setShowTerminal(true);
      setRunOutput('For HTML/CSS, please click the "Go Live" button in the blue status bar at the bottom right.');
      return;
    }

    setIsRunning(true);
    setShowTerminal(true);
    setRunOutput('Running...\n');

    try {
      const response = await fetch('http://localhost:5000/api/execute/run', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${user.token}`
        },
        body: JSON.stringify({
          language,
          code: window.getMonacoCode ? window.getMonacoCode() : activeFile.content
        })
      });

      const data = await response.json();
      if (data.error && !data.output) {
        setRunOutput(`Error:\n${data.error}`);
      } else {
        setRunOutput(`${data.output || ''}${data.error ? '\nStderr: ' + data.error : ''}`);
      }
    } catch (error) {
      setRunOutput(`Failed to connect to execution engine:\n${error.message}`);
    } finally {
      setIsRunning(false);
    }
  };

  if (isInitializing || !roomPrefix) {
    return <div className="flex h-screen w-screen items-center justify-center bg-[#1e1e1e] text-[#cccccc]">Loading Code-Pilot...</div>;
  }

  const tabs = openTabs.map(id => files.find(f => f.id === id)).filter(Boolean);

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[#1e1e1e] text-[#cccccc] font-sans">
      <ToastContainer theme="dark" position="bottom-right" />
      
      {/* Top Navbar / Titlebar */}
      <div className="h-8 bg-[#323233] flex items-center justify-between px-3 select-none">
        <div className="flex items-center gap-4 text-xs">
          <span className="font-semibold text-white">Code-Pilot IDE</span>
          <div className="flex gap-1 text-[#cccccc] relative" onMouseLeave={() => setActiveMenu(null)}>
            <div className="relative group">
              <span className="cursor-pointer hover:bg-white/10 px-2 py-1 rounded" onMouseEnter={() => setActiveMenu('file')} onClick={() => setActiveMenu(activeMenu === 'file' ? null : 'file')}>File</span>
              {activeMenu === 'file' && (
                <div className="absolute top-full left-0 mt-1 w-48 bg-[#252526] border border-[#333] rounded shadow-xl py-1 z-50">
                  <div className="px-4 py-1.5 hover:bg-[#007fd4] hover:text-white cursor-pointer" onClick={() => { setActiveMenu(null); document.getElementById('global-file-upload')?.click(); }}>Upload File...</div>
                  <div className="px-4 py-1.5 hover:bg-[#007fd4] hover:text-white cursor-pointer" onClick={() => { setActiveMenu(null); document.getElementById('global-folder-upload')?.click(); }}>Upload Folder...</div>
                  <div className="px-4 py-1.5 hover:bg-[#007fd4] hover:text-white cursor-pointer" onClick={() => { setActiveMenu(null); setActiveActivity('files'); }}>Explore Workspace</div>
                </div>
              )}
            </div>
            
            <div className="relative group">
              <span className="cursor-pointer hover:bg-white/10 px-2 py-1 rounded" onMouseEnter={() => setActiveMenu('edit')} onClick={() => setActiveMenu(activeMenu === 'edit' ? null : 'edit')}>Edit</span>
              {activeMenu === 'edit' && (
                <div className="absolute top-full left-0 mt-1 w-48 bg-[#252526] border border-[#333] rounded shadow-xl py-1 z-50">
                  <div className="px-4 py-1.5 hover:bg-[#007fd4] hover:text-white cursor-pointer flex justify-between" onClick={() => { setActiveMenu(null); if (window.editorUndo) window.editorUndo(); }}>
                    <span>Undo</span><span className="text-xs text-gray-500">Ctrl+Z</span>
                  </div>
                  <div className="px-4 py-1.5 hover:bg-[#007fd4] hover:text-white cursor-pointer flex justify-between" onClick={() => { setActiveMenu(null); if (window.editorRedo) window.editorRedo(); }}>
                    <span>Redo</span><span className="text-xs text-gray-500">Ctrl+Y</span>
                  </div>
                </div>
              )}
            </div>

            <div className="relative group">
              <span className="cursor-pointer hover:bg-white/10 px-2 py-1 rounded" onMouseEnter={() => setActiveMenu('terminal')} onClick={() => setActiveMenu(activeMenu === 'terminal' ? null : 'terminal')}>Terminal</span>
              {activeMenu === 'terminal' && (
                <div className="absolute top-full left-0 mt-1 w-48 bg-[#252526] border border-[#333] rounded shadow-xl py-1 z-50">
                  <div className="px-4 py-1.5 hover:bg-[#007fd4] hover:text-white cursor-pointer" onClick={() => { setActiveMenu(null); setShowTerminal(!showTerminal); }}>Toggle Terminal</div>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button 
            onClick={handleRun} 
            disabled={isRunning || !activeFileId}
            className="flex items-center gap-1.5 text-xs text-white bg-green-600 hover:bg-green-700 px-2.5 py-0.5 rounded transition-colors disabled:opacity-50"
          >
            {isRunning ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
            {isRunning ? 'Running' : 'Run'}
          </button>
          <button onClick={handleShare} className="flex items-center gap-1.5 text-xs text-[#cccccc] hover:text-white bg-[#007fd4] hover:bg-[#0060a0] px-2 py-0.5 rounded transition-colors">
            <Share2 size={12} /> Share
          </button>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Activity Bar */}
        <div className="w-12 bg-[#333333] flex flex-col items-center justify-between py-2 border-r border-[#252526]">
          <div className="flex flex-col gap-4 w-full items-center">
            <div className={`p-2 cursor-pointer ${activeActivity === 'files' ? 'text-white border-l-2 border-white' : 'text-gray-500 hover:text-white'}`} onClick={() => setActiveActivity('files')} title="Explorer">
              <Files size={24} strokeWidth={1.5} />
            </div>
            <div className={`p-2 cursor-pointer ${activeActivity === 'users' ? 'text-white border-l-2 border-white' : 'text-gray-500 hover:text-white'}`} onClick={() => setActiveActivity('users')} title="Collaborators">
              <Users size={24} strokeWidth={1.5} />
            </div>
            <div className={`p-2 cursor-pointer ${showTerminal ? 'text-white border-l-2 border-white' : 'text-gray-500 hover:text-white'}`} onClick={() => setShowTerminal(!showTerminal)} title="Terminal">
              <PlaySquare size={24} strokeWidth={1.5} />
            </div>
            <div 
              className={`p-2 my-2 cursor-pointer relative group flex justify-center ${showAiChat ? 'text-white' : 'text-gray-500 hover:text-white'}`}
              onClick={() => setShowAiChat(!showAiChat)}
              title="AI Assistant (Ctrl+L)"
            >
              <Bot size={24} strokeWidth={1.5} className={showAiChat ? 'drop-shadow-[0_0_8px_rgba(0,127,212,0.8)] text-[#007fd4]' : ''}/>
              {showAiChat && <div className="absolute left-0 top-0 h-full w-[2px] bg-[#007fd4]"></div>}
            </div>
          </div>
          <div className="flex flex-col gap-4 w-full items-center text-gray-500 relative">
            {user ? (
              <>
                <div 
                  onClick={() => setShowProfile(!showProfile)}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white cursor-pointer hover:ring-2 hover:ring-[#007fd4] transition-all overflow-hidden"
                  style={{ backgroundColor: user.profilePic ? 'transparent' : user.color }}
                  title="Profile"
                >
                  {user.profilePic ? (
                    <img src={user.profilePic} alt={user.username} className="w-full h-full object-cover" />
                  ) : (
                    user.username.charAt(0).toUpperCase()
                  )}
                </div>
                {showProfile && (
                  <UserProfilePopover 
                    user={user} 
                    onClose={() => setShowProfile(false)} 
                    onLogout={handleLogout} 
                    onUpdateUser={setUser}
                  />
                )}
              </>
            ) : (
              <button onClick={() => setShowAuthModal(true)} className="p-2 hover:text-white" title="Login">
                <UserCircle size={24} strokeWidth={1.5} />
              </button>
            )}
          </div>
        </div>

        {/* Primary Sidebar (Explorer) */}
        {activeActivity === 'files' && (
          <div className="w-64 bg-[#252526] border-r border-[#1e1e1e] flex flex-col">
            <FileExplorer requireAuth={requireAuth} />
          </div>
        )}

        {/* Collaborators Panel */}
        {activeActivity === 'users' && (
          <div className="w-64 bg-[#252526] border-r border-[#1e1e1e] flex flex-col select-none">
            <div className="px-4 py-2 text-xs font-bold text-[#bbbbbb] tracking-wider uppercase border-b border-[#333]">
              Collaborators
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {collaborators.length === 0 ? (
                <div className="text-gray-500 text-sm p-2">No one else is here.</div>
              ) : (
                collaborators.map((c, i) => (
                  <div key={i} className="flex items-center justify-between p-2 hover:bg-[#2a2d2e] rounded group">
                    <div className="flex items-center gap-2 cursor-pointer">
                      <div className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] text-white font-bold" style={{ backgroundColor: c.color || '#007fd4' }}>
                        {c.name.charAt(0).toUpperCase()}
                      </div>
                      <span className="text-[13px] text-[#cccccc]">{c.name} {c.name === user?.username ? '(You)' : ''}</span>
                    </div>
                    {workspaceOwnerId && workspaceOwnerId === user?._id && c.userId && c.userId !== user?._id && (
                      <button 
                        onClick={() => handleKickUser(c.userId, c.name)}
                        className="opacity-0 group-hover:opacity-100 text-red-400 hover:text-red-500 hover:bg-red-500/10 p-1 rounded transition-all text-xs"
                        title="Remove user"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Main Editor Area */}
        <div className="flex-1 flex flex-col min-w-0 bg-[#1e1e1e] relative">
          
          {/* Tabs */}
          {tabs.length > 0 && (
            <div className="flex bg-[#2d2d2d] overflow-x-auto min-h-[35px] select-none">
              {tabs.map((tab) => (
                <div 
                  key={tab.id}
                  className={`flex items-center gap-2 px-3 py-1.5 border-r border-[#1e1e1e] min-w-[120px] max-w-[200px] cursor-pointer group ${activeFileId === tab.id ? 'bg-[#1e1e1e] border-t border-t-[#007fd4] text-white' : 'text-gray-400 hover:bg-[#2b2d2e]'}`}
                  onClick={() => setActiveFile(tab.id)}
                >
                  <File size={14} className="text-[#519aba]" />
                  <span className="truncate flex-1 text-[13px]">{tab.name}</span>
                  <button 
                    className={`p-0.5 rounded hover:bg-[#333333] ${activeFileId === tab.id ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
                    onClick={(e) => { e.stopPropagation(); closeTab(tab.id); }}
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Editor Container */}
          <div className="flex-1 relative overflow-hidden">
            {activeFileId && user ? (
              <CollaborativeEditor key={activeFileId} roomName={`${roomPrefix}-file-${activeFileId}`} user={user} />
            ) : (
              <div className="flex h-full flex-col items-center justify-center text-gray-500">
                {!user ? 'Please Sign In to view and edit files' : 'Select a file to start editing'}
              </div>
            )}
          </div>

          {/* Terminal / Output Panel */}
          {showTerminal && (
            <div className="h-48 border-t border-[#333333] bg-[#1e1e1e] flex flex-col">
              <div className="flex items-center justify-between px-4 py-1.5 border-b border-[#333] bg-[#252526]">
                <span className="text-[13px] font-medium text-[#e5e5e5]">Output</span>
                <button onClick={() => setShowTerminal(false)} className="text-gray-400 hover:text-white"><X size={14} /></button>
              </div>
              <div className="flex-1 p-4 overflow-y-auto font-mono text-[13px] text-[#cccccc] whitespace-pre-wrap">
                {runOutput || 'Click the Run button above to execute your code...'}
              </div>
            </div>
          )}
        </div>

        {/* Secondary Sidebar (AI Agent) */}
        {showAiChat && (
          <div className="w-80 border-l border-[#333333] bg-[#252526] flex flex-col">
            <AIChat token={user?.token} onClose={() => setShowAiChat(false)} />
          </div>
        )}
      </div>

      {/* Status Bar */}
      <div className="h-[22px] bg-[#007acc] text-white flex items-center justify-between px-3 text-xs select-none">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1 cursor-pointer hover:bg-white/10 px-1 rounded transition-colors"><Share2 size={12}/> Live Share</span>
          {user && <span>Room: {roomPrefix}</span>}
        </div>
        <div className="flex items-center gap-4">
          {files.find(f => f.id === activeFileId)?.name?.endsWith('.html') && (
            <span 
              onClick={() => {
                if (window.getMonacoCode) {
                   useWorkspaceStore.getState().updateNodeContent(activeFileId, window.getMonacoCode());
                }
                window.open(`/preview?room=${roomPrefix}&file=${activeFileId}`, '_blank');
              }}
              className="flex items-center gap-1 cursor-pointer hover:bg-white/20 px-2 rounded font-medium transition-colors"
              title="Open full screen HTML Preview"
            >
              <ExternalLink size={12} /> Go Live
            </span>
          )}
          <span>Ln 1, Col 1</span>
          <span>Spaces: 2</span>
          <span>UTF-8</span>
          <span>{files.find(f => f.id === activeFileId)?.name?.split('.').pop()?.toUpperCase() || 'JavaScript'}</span>
        </div>
      </div>

      {showAuthModal && (
        <AuthModal 
          onClose={() => setShowAuthModal(false)} 
          onLogin={(userData) => {
            setUser(userData);
            toast.success(`Welcome back, ${userData.username}!`);
          }} 
        />
      )}
    </div>
  );
}

export default App;
