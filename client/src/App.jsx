import './App.css';
import CollaborativeEditor from './components/CollaborativeEditor';
import AIChat from './components/AIChat';
import AuthModal from './components/AuthModal';
import UserProfilePopover from './components/UserProfilePopover';
import SettingsModal from './components/SettingsModal';
import FileExplorer from './components/FileExplorer';
import ExecutionTerminal from './components/ExecutionTerminal';
import AccessGate from './components/AccessGate';
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { useState, useEffect, useRef } from 'react';
import { useWorkspaceStore } from './store/workspaceStore';
import { io } from 'socket.io-client';
import useWebRTC from './hooks/useWebRTC';
import { buildPreviewHtml } from './utils/previewBuilder';
import { File, X, Share2, UserCircle, Files, Users, PlaySquare, Bot, Upload, FolderPlus, FilePlus, Play, Loader2, ExternalLink, Phone, PhoneOff, MonitorUp, Sparkles, Mic, MicOff, MessageSquare, Send, Settings } from 'lucide-react';

function App() {
  const { files, activeFileId, openTabs, setActiveFile, closeTab, connectSync } = useWorkspaceStore();
  const statusBarTabSize = useWorkspaceStore((s) => s.editorSettings.tabSize);
  const [user, setUser] = useState(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [isInitializing, setIsInitializing] = useState(true);
  const [activeActivity, setActiveActivity] = useState('files');
  const [showTerminal, setShowTerminal] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [collaborators, setCollaborators] = useState([]);
  const [workspaceOwnerId, setWorkspaceOwnerId] = useState(null);
  const [showAiChat, setShowAiChat] = useState(() => {
    const saved = localStorage.getItem('showAiChat');
    return saved !== null ? JSON.parse(saved) : false;
  });
  const [workspaceInfo, setWorkspaceInfo] = useState(null);
  const [incomingRequests, setIncomingRequests] = useState([]);
  const [bannedUsersList, setBannedUsersList] = useState([]);
  const [socket, setSocket] = useState(null);
  
  // Team Chat State
  const [teamMessages, setTeamMessages] = useState([]);
  const [chatMessage, setChatMessage] = useState('');
  const chatScrollRef = useRef(null);

  // Determine the collaborative room prefix based on the URL
  const [roomPrefix, setRoomPrefix] = useState('');
  useEffect(() => {
    let url = new URL(window.location.href);
    let roomId = url.searchParams.get('room');
    
    if (!roomId) {
      const lastRoomId = localStorage.getItem('lastRoomId');
      if (lastRoomId) {
        roomId = lastRoomId;
      } else {
        roomId = Math.random().toString(36).substring(2, 9);
      }
      url.searchParams.set('room', roomId);
      window.history.replaceState({}, '', url);
    }
    
    localStorage.setItem('lastRoomId', roomId);
    setRoomPrefix(roomId);
  }, []);

  // WebRTC Hooks
  const { isInCall, isScreenSharing, isMuted, activePeers, joinCall, leaveCall, toggleScreenShare, toggleMute } = useWebRTC(socket, roomPrefix, user?._id);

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

  useEffect(() => {
    localStorage.setItem('showAiChat', JSON.stringify(showAiChat));
  }, [showAiChat]);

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

  // Connect to global Socket for notifications and chat
  useEffect(() => {
    if (user && user.token && roomPrefix) {
      const newSocket = io('http://localhost:5000', {
        auth: { token: user.token }
      });
      setSocket(newSocket);
      
      newSocket.emit('join-workspace', { roomId: roomPrefix });

      newSocket.on('access_request', (data) => {
        if (data.roomId === roomPrefix) {
          toast.info(`🔔 ${data.username} is requesting access to your workspace!`);
          setIncomingRequests(prev => [...prev, data]);
        }
      });

      newSocket.on('access_handled', (data) => {
        if (data.roomId === roomPrefix) {
          if (data.action === 'approve') {
            toast.success('Access Approved! Reloading workspace...');
            setTimeout(() => window.location.reload(), 1000);
          } else {
            toast.error('Your access request was denied.');
          }
        }
      });
      
      newSocket.on('receive-team-chat', (messageObj) => {
        setTeamMessages(prev => [...prev, messageObj]);
        setTimeout(() => {
          if (chatScrollRef.current) {
            chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
          }
        }, 100);
      });

      return () => {
        newSocket.disconnect();
        setSocket(null);
      };
    }
  }, [user, roomPrefix]);

  const handleApproveRequest = async (userId) => {
    try {
      await fetch(`http://localhost:5000/api/workspaces/room/${roomPrefix}/handle-request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${user.token}` },
        body: JSON.stringify({ targetUserId: userId, action: 'approve' })
      });
      setIncomingRequests(prev => prev.filter(req => req.userId !== userId));
      toast.success('User approved!');
    } catch (err) { toast.error('Failed to approve'); }
  };

  const handleDenyRequest = async (userId) => {
    try {
      await fetch(`http://localhost:5000/api/workspaces/room/${roomPrefix}/handle-request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${user.token}` },
        body: JSON.stringify({ targetUserId: userId, action: 'deny' })
      });
      setIncomingRequests(prev => prev.filter(req => req.userId !== userId));
      toast.info('User denied.');
    } catch (err) { toast.error('Failed to deny'); }
  };

  // Connect to Yjs once user is authenticated and room is ready
  useEffect(() => {
    if (user && user.token && roomPrefix) {
      // Fetch workspace info
      fetch(`http://localhost:5000/api/workspaces/room/${roomPrefix}`, {
        headers: { 'Authorization': `Bearer ${user.token}` }
      })
      .then(res => res.json())
      .then(data => {
        setWorkspaceInfo(data);
        if (data && data.owner) {
          const ownerId = typeof data.owner === 'object' ? data.owner._id : data.owner;
          setWorkspaceOwnerId(ownerId);
          if (data.pendingRequests) {
             setIncomingRequests(data.pendingRequests.map(u => ({ userId: u._id, username: u.username, color: u.color })));
          }
          if (data.bannedUsers) {
             setBannedUsersList(data.bannedUsers.map(u => ({ userId: u._id, username: u.username, color: u.color })));
          }
        }
        
        // Only connect to Yjs if not denied
        if (data.access !== 'denied' && data.access !== 'banned') {
          connectSync(user.token, roomPrefix);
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
        setBannedUsersList(prev => [...prev, { userId: targetUserId, username: targetUserName }]);
      } else {
        const err = await res.json();
        toast.error(err.error || 'Failed to remove user');
      }
    } catch (err) {
      console.error(err);
      toast.error('Failed to communicate with server');
    }
  };

  const handleUnbanUser = async (targetUserId, targetUserName) => {
    try {
      const res = await fetch(`http://localhost:5000/api/workspaces/room/${roomPrefix}/unban`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${user.token}`
        },
        body: JSON.stringify({ targetUserId })
      });
      if (res.ok) {
        toast.success(`${targetUserName} is now unbanned and can rejoin!`);
        setBannedUsersList(prev => prev.filter(b => b.userId !== targetUserId));
      } else {
        const err = await res.json();
        toast.error(err.error || 'Failed to unban user');
      }
    } catch (err) {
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
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-gradient-to-br from-[#1e1e1e] to-[#0d0d0d] text-[#cccccc] font-sans selection:bg-[#007fd4] selection:text-white">
      <ToastContainer theme="dark" position="bottom-right" toastClassName="backdrop-blur-md bg-[#1e1e1e]/90 border border-[#333] shadow-2xl rounded-xl" />
      
      {/* Top Navbar / Titlebar */}
      <div className="h-10 bg-[#1e1e1e]/80 backdrop-blur-md flex items-center justify-between px-4 select-none shrink-0 border-b border-[#333333] shadow-sm z-50">
        <div className="flex items-center gap-6 text-xs">
          <span className="font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-[#007fd4] to-[#00bfff] tracking-wider text-sm flex items-center gap-2">
            <Sparkles size={14} className="text-[#007fd4]" />
            Code-Pilot
          </span>
          <div className="flex gap-1 text-[#cccccc] relative font-medium" onMouseLeave={() => setActiveMenu(null)}>
            <div className="relative group">
              <span className="cursor-pointer hover:bg-white/10 px-3 py-1.5 rounded transition-colors" onMouseEnter={() => setActiveMenu('file')} onClick={() => setActiveMenu(activeMenu === 'file' ? null : 'file')}>File</span>
              {activeMenu === 'file' && (
                <div className="absolute top-full left-0 mt-2 w-56 bg-[#252526]/95 backdrop-blur-xl border border-[#333] rounded-lg shadow-2xl py-2 z-50 overflow-hidden transform origin-top-left transition-all">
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
        <div className="flex items-center gap-3">
          {/* Notification Bell for Requests */}
          {workspaceOwnerId === user?._id && (
            <div className="relative flex items-center justify-center group cursor-pointer">
              <div className="w-7 h-7 rounded hover:bg-white/10 text-gray-300 hover:text-white flex items-center justify-center relative transition-colors">
                <Users size={16} />
                {incomingRequests.length > 0 && (
                  <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[9px] font-bold w-4 h-4 rounded-full flex items-center justify-center">
                    {incomingRequests.length}
                  </span>
                )}
              </div>
              {/* Dropdown */}
              {incomingRequests.length > 0 && (
                <div className="absolute top-full right-0 mt-1 w-64 bg-[#252526] border border-[#333] shadow-xl rounded-md hidden group-hover:block z-50">
                  <div className="p-2 border-b border-[#333] text-xs font-bold text-gray-400">Access Requests</div>
                  {incomingRequests.map(req => (
                    <div key={req.userId} className="p-3 border-b border-[#333] last:border-0 text-sm">
                      <div className="flex items-center gap-2 mb-2">
                        <div className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] text-white" style={{ backgroundColor: req.color || '#007fd4' }}>
                          {req.username?.charAt(0).toUpperCase()}
                        </div>
                        <span className="text-white truncate">{req.username}</span>
                      </div>
                      <div className="flex gap-2">
                        <button onClick={() => handleApproveRequest(req.userId)} className="flex-1 bg-green-600 hover:bg-green-700 text-white text-xs py-1 rounded">Approve</button>
                        <button onClick={() => handleDenyRequest(req.userId)} className="flex-1 bg-red-600 hover:bg-red-700 text-white text-xs py-1 rounded">Deny</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          <button 
            onClick={handleRun} 
            disabled={isRunning || !activeFileId}
            className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide uppercase text-white bg-gradient-to-r from-green-600 to-emerald-500 hover:from-green-500 hover:to-emerald-400 px-3 py-1 rounded-md transition-all disabled:opacity-50 shadow-lg shadow-green-900/20"
          >
            {isRunning ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
            {isRunning ? 'Running' : 'Run'}
          </button>
          <button onClick={handleShare} className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide uppercase text-white bg-gradient-to-r from-[#007fd4] to-blue-500 hover:from-blue-500 hover:to-blue-400 px-3 py-1 rounded-md transition-all shadow-lg shadow-blue-900/20">
            <Share2 size={14} /> Share
          </button>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden z-10 relative">
        {/* Activity Bar */}
        <div className="w-14 bg-[#1a1a1a] flex flex-col items-center justify-between py-4 border-r border-[#252526] shadow-xl z-20">
          <div className="flex flex-col gap-4 w-full items-center">
            {/* 1. Files / Explorer */}
            <div className={`p-2 cursor-pointer ${activeActivity === 'files' ? 'text-white border-l-2 border-white' : 'text-gray-500 hover:text-white'}`} onClick={() => setActiveActivity(activeActivity === 'files' ? null : 'files')} title="Explorer">
              <Files size={24} strokeWidth={1.5} />
            </div>
            
            {/* 2. AI Assistant (Sparkles) */}
            <div 
              className={`p-2 cursor-pointer relative group flex justify-center ${showAiChat ? 'text-white' : 'text-gray-500 hover:text-white'}`}
              onClick={() => setShowAiChat(!showAiChat)}
              title="AI Assistant (Press Ctrl+L)"
            >
              <Sparkles size={24} strokeWidth={1.5} className={showAiChat ? 'drop-shadow-[0_0_8px_rgba(0,127,212,0.8)] text-[#007fd4]' : ''}/>
              {showAiChat && <div className="absolute left-0 top-0 h-full w-[2px] bg-[#007fd4]"></div>}
            </div>

            {/* 3. Collaborators (Users) */}
            <div className={`p-2 cursor-pointer ${activeActivity === 'users' ? 'text-white border-l-2 border-white' : 'text-gray-500 hover:text-white'}`} onClick={() => setActiveActivity(activeActivity === 'users' ? null : 'users')} title="Collaborators">
              <Users size={24} strokeWidth={1.5} />
            </div>

            {/* 4. Team Communication (Voice/Chat) */}
            <div className={`p-2 cursor-pointer ${activeActivity === 'voice' ? 'text-white border-l-2 border-white' : 'text-gray-500 hover:text-white'}`} onClick={() => setActiveActivity(activeActivity === 'voice' ? null : 'voice')} title="Team Communication">
              <MessageSquare size={24} strokeWidth={1.5} className={isInCall ? 'text-green-500 animate-pulse' : ''} />
            </div>

            {/* 5. Terminal */}
            <div className={`p-2 cursor-pointer ${showTerminal ? 'text-white border-l-2 border-white' : 'text-gray-500 hover:text-white'}`} onClick={() => setShowTerminal(!showTerminal)} title="Terminal">
              <PlaySquare size={24} strokeWidth={1.5} />
            </div>
          </div>
          
          <div className="flex flex-col gap-4 w-full items-center text-gray-500 relative mb-4">
            {user ? (
              <>
                <div className="p-2 cursor-pointer relative" onClick={() => setShowProfile(!showProfile)}>
                  <div 
                    className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white cursor-pointer hover:ring-2 hover:ring-[#007fd4] transition-all overflow-hidden"
                    style={{ backgroundColor: user.profilePic ? 'transparent' : user.color || '#2563eb' }}
                  >
                    {user.profilePic ? (
                      <img src={user.profilePic} alt={user.username} className="w-full h-full object-cover" />
                    ) : (
                      user.username.charAt(0).toUpperCase()
                    )}
                  </div>
                  {showProfile && (
                    <div className="absolute bottom-10 left-10">
                      <UserProfilePopover 
                        user={user} 
                        onClose={() => setShowProfile(false)} 
                        onLogout={() => {
                          setUser(null);
                          setShowProfile(false);
                        }} 
                      />
                    </div>
                  )}
                </div>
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
                      <div className="flex flex-col">
                        <span className="text-[13px] text-[#cccccc] leading-tight">
                          {c.name} {c.name === user?.username ? '(You)' : ''}
                        </span>
                        {workspaceOwnerId === c.userId && (
                          <span className="text-[9px] font-bold text-[#007fd4] uppercase tracking-wider">Admin</span>
                        )}
                      </div>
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
              

              
              {workspaceOwnerId && workspaceOwnerId === user?._id && bannedUsersList.length > 0 && (
                <div className="mt-4 border-t border-[#333] pt-4">
                  <div className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider mb-2 px-2">Banned Users</div>
                  {bannedUsersList.map((b, i) => (
                    <div key={i} className="flex items-center justify-between p-2 hover:bg-[#2a2d2e] rounded group">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] text-white font-bold opacity-50 bg-red-800">
                          {b.username?.charAt(0).toUpperCase()}
                        </div>
                        <span className="text-[13px] text-gray-500 line-through">{b.username}</span>
                      </div>
                      <button 
                        onClick={() => handleUnbanUser(b.userId, b.username)}
                        className="opacity-0 group-hover:opacity-100 text-green-400 hover:text-green-500 hover:bg-green-500/10 p-1 rounded transition-all text-xs"
                        title="Unban user"
                      >
                        Unban
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Voice Channels Panel */}
        {activeActivity === 'voice' && (
          <div className="w-64 bg-[#252526] border-r border-[#1e1e1e] flex flex-col select-none relative">
            <div className="px-4 py-2 text-xs font-bold text-[#bbbbbb] tracking-wider uppercase border-b border-[#333]">
              Team Communication
            </div>
            
            {/* Top Half: Voice Channel */}
            <div className="h-[40%] flex flex-col border-b border-[#333]">
              <div className="p-2 overflow-y-auto flex-1">
                {/* The Channel Header */}
                <div className="flex items-center gap-2 text-white font-bold text-sm tracking-wide p-2 hover:bg-[#2a2d2e] rounded cursor-pointer group">
                  <Phone size={16} className={isInCall ? 'text-green-500 animate-pulse' : 'text-gray-400'} />
                  Team Voice
                </div>
                
                {/* Active Peers */}
                <div className="ml-6 space-y-1 mt-1">
                  {activePeers.length === 0 && !isInCall ? (
                    <div className="text-gray-500 text-xs italic">Empty</div>
                  ) : (
                    <>
                      {isInCall && (
                        <div className="flex items-center gap-2 p-1 rounded group">
                          <div className="w-6 h-6 rounded-full bg-green-600 flex items-center justify-center text-[10px] text-white font-bold relative shadow-lg shadow-green-900/50">
                            {user?.username?.charAt(0).toUpperCase()}
                            <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-green-400 rounded-full border border-[#252526]"></span>
                          </div>
                          <span className="text-sm text-green-400 font-medium">{user?.username}</span>
                        </div>
                      )}
                      {activePeers.map((p, i) => (
                        <div key={i} className="flex items-center gap-2 p-1 hover:bg-[#2a2d2e] rounded group transition-colors">
                          <div className="w-6 h-6 rounded-full bg-[#007fd4] flex items-center justify-center text-[10px] text-white font-bold relative">
                            {p.name.charAt(0).toUpperCase()}
                            <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-green-400 rounded-full border border-[#252526]"></span>
                          </div>
                          <span className="text-sm text-gray-300 font-medium">{p.name}</span>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              </div>

              {/* Discord-style middle voice controls */}
              <div className="h-14 bg-[#1e1e1e] flex items-center px-3 shrink-0">
                <div className="flex gap-2 w-full">
                  <button 
                    onClick={isInCall ? leaveCall : joinCall} 
                    className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded text-xs font-bold transition-all shadow-md ${isInCall ? 'bg-red-500 hover:bg-red-600 text-white' : 'bg-green-600 hover:bg-green-700 text-white'}`}
                  >
                    {isInCall ? <PhoneOff size={14} /> : <Phone size={14} />} 
                    {isInCall ? 'Disconnect' : 'Join Voice'}
                  </button>
                  {isInCall && (
                    <>
                      <button 
                        onClick={toggleMute} 
                        className={`p-1.5 rounded transition-all shadow-md ${isMuted ? 'bg-red-500 text-white' : 'bg-[#36393f] text-gray-400 hover:text-white hover:bg-[#4f545c]'}`}
                        title={isMuted ? "Unmute" : "Mute"}
                      >
                        {isMuted ? <MicOff size={14} /> : <Mic size={14} />}
                      </button>
                      <button 
                        onClick={toggleScreenShare} 
                        className={`p-1.5 rounded transition-all shadow-md ${isScreenSharing ? 'bg-green-500 text-white' : 'bg-[#36393f] text-gray-400 hover:text-white hover:bg-[#4f545c]'}`}
                        title={isScreenSharing ? "Stop Sharing" : "Share Screen"}
                      >
                        <MonitorUp size={14} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Bottom Half: Text Chat */}
            <div className="flex-1 flex flex-col overflow-hidden bg-[#252526]">
              <div className="px-4 py-2 border-b border-[#333] flex items-center gap-2 text-white font-bold text-sm tracking-wide bg-[#2a2d2e]">
                <MessageSquare size={14} /> Team Chat
              </div>
              
              <div ref={chatScrollRef} className="flex-1 overflow-y-auto p-3 space-y-3">
                {teamMessages.length === 0 ? (
                  <div className="text-gray-500 text-xs text-center mt-4">No messages yet. Say hi! 👋</div>
                ) : (
                  teamMessages.map((msg, i) => {
                    const isMe = msg.userId === user?._id || msg.username === user?.username;
                    return (
                      <div key={i} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                        <div className={`flex items-baseline gap-2 ${isMe ? 'flex-row-reverse' : ''}`}>
                          <span className="text-xs font-bold" style={{ color: msg.color || '#007fd4' }}>{msg.username}</span>
                          <span className="text-[10px] text-gray-500">{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        </div>
                        <span className={`text-[13px] mt-0.5 break-words select-text cursor-text px-2 py-1.5 rounded-lg max-w-[90%] shadow-sm ${isMe ? 'bg-blue-600 text-white rounded-br-none' : 'bg-[#333] text-gray-200 rounded-bl-none'}`}>{msg.message}</span>
                      </div>
                    );
                  })
                )}
              </div>
              
              <div className="p-3 bg-[#1e1e1e] border-t border-[#333]">
                <form 
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!chatMessage.trim()) return;
                    socket.emit('send-team-chat', { roomId: roomPrefix, message: chatMessage });
                    setChatMessage('');
                  }}
                  className="flex bg-[#333] rounded overflow-hidden shadow-inner"
                >
                  <input 
                    type="text" 
                    value={chatMessage}
                    onChange={(e) => setChatMessage(e.target.value)}
                    placeholder="Message Team..."
                    className="flex-1 bg-transparent text-white text-[13px] px-3 py-2 outline-none"
                  />
                  <button type="submit" className="px-3 text-gray-400 hover:text-white transition-colors bg-[#444] hover:bg-[#555]">
                    <Send size={14} />
                  </button>
                </form>
              </div>
            </div>

          </div>
        )}

        {/* Main Editor Area */}
        <div className="flex-1 flex flex-col min-w-0 bg-[#1e1e1e] relative">
          
          {/* Request Access Gate */}
      {workspaceInfo && (workspaceInfo.access === 'denied' || workspaceInfo.access === 'banned') && (
        <div className="absolute inset-0 z-[100]">
           <AccessGate workspaceInfo={workspaceInfo} token={user.token} roomPrefix={roomPrefix} />
        </div>
      )}

      {/* Main Workspace UI */}
      {/* Header */}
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
          <div className="flex-1 relative overflow-hidden bg-[#1e1e1e]">
            {activeFileId && user ? (
              files.find(f => f.id === activeFileId)?.name.match(/\.(png|jpg|jpeg|gif|webp|svg|ico)$/i) ? (
                <div className="flex w-full h-full items-center justify-center overflow-auto p-8" style={{ backgroundImage: 'url("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAHElEQVQYV2N89+7df2IAzIjyYGNjYyPIkEQzFAAAOaQZ82531OAAAAAASUVORK5CYII=")', backgroundRepeat: 'repeat' }}>
                  <img src={files.find(f => f.id === activeFileId)?.content} alt="Preview" className="max-w-full max-h-full object-contain shadow-lg" />
                </div>
              ) : (
                <CollaborativeEditor key={activeFileId} roomName={`${roomPrefix}-file-${activeFileId}`} user={user} />
              )
            ) : (
              <div className="flex h-full flex-col items-center justify-center text-gray-500">
                {!user ? 'Please Sign In to view and edit files' : 'Select a file to start editing'}
              </div>
            )}
          </div>

          {/* Terminal / Interactive Terminal */}
          {showTerminal && user && (
            <ExecutionTerminal token={user.token} roomId={roomPrefix} />
          )}
        </div>

        {/* Secondary Sidebar (AI Agent) */}
        {showAiChat && (
          <div className="w-80 border-l border-[#333333] bg-[#252526] flex flex-col">
            <div className="flex-1 overflow-hidden flex flex-col">
              <AIChat token={user?.token} onClose={() => setShowAiChat(false)} />
            </div>
          </div>
        )}
      </div>

      {/* Status Bar */}
      <div className="h-[22px] bg-[#007acc] text-white flex items-center justify-between px-3 text-xs select-none">
        <div className="flex items-center gap-4">
          <span onClick={handleShare} className="flex items-center gap-1 cursor-pointer hover:bg-white/10 px-1 rounded transition-colors"><Share2 size={12}/> Live Share</span>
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
          <span>Spaces: {statusBarTabSize || 2}</span>
          <span>UTF-8</span>
          <span>{files.find(f => f.id === activeFileId)?.name?.split('.').pop()?.toUpperCase() || 'JavaScript'}</span>
          <span 
            onClick={() => setShowSettings(true)}
            className="flex items-center gap-1 cursor-pointer hover:bg-white/20 px-1.5 rounded transition-colors"
            title="Editor Settings"
          >
            <Settings size={12} /> Settings
          </span>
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
      {showSettings && (
        <SettingsModal onClose={() => setShowSettings(false)} />
      )}
    </div>
  );
}

export default App;
