import React, { useState, useEffect, useRef } from 'react';
import { Sparkles, ArrowRight, Loader2, Plus, X, Clock, Paperclip, Trash2, Mic, MicOff, ChevronDown, Bot, User } from 'lucide-react';
import { useWorkspaceStore } from '../store/workspaceStore';
import { toast } from 'react-toastify';
import ReactMarkdown from 'react-markdown';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';

// Helper to get room ID from URL
const getRoomId = () => {
  try {
    return new URL(window.location.href).searchParams.get('room');
  } catch { return null; }
};

// Helper to load all chats from localStorage
const loadAllChats = () => {
  const room = getRoomId();
  if (!room) return [];
  try {
    const saved = localStorage.getItem(`all_chats_${room}`);
    return saved ? JSON.parse(saved) : [];
  } catch { return []; }
};

// Helper to save all chats to localStorage
const saveAllChats = (chats) => {
  const room = getRoomId();
  if (!room) return;
  try {
    localStorage.setItem(`all_chats_${room}`, JSON.stringify(chats.slice(0, 5)));
  } catch (err) {
    console.error('Failed to save chats:', err);
  }
};

const AIChat = ({ token, onClose }) => {
  const [allChats, setAllChats] = useState(() => loadAllChats());
  const [currentChatId, setCurrentChatId] = useState(() => allChats.length > 0 ? allChats[0].id : Date.now());
  const [messages, setMessages] = useState(() => allChats.length > 0 ? allChats[0].messages : []);
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isAuto, setIsAuto] = useState(true);
  const [showHistory, setShowHistory] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isListening, setIsListening] = useState(false);
  const [selectedModel, setSelectedModel] = useState({ id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash' });
  const [showModelSelect, setShowModelSelect] = useState(false);
  const { files, activeFileId } = useWorkspaceStore();
  const chatEndRef = useRef(null);
  const fileInputRef = useRef(null);
  const recognitionRef = useRef(null);
  const inputRef = useRef(null);

  // Initialize Speech Recognition
  useEffect(() => {
    if ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window) {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onresult = (event) => {
        let currentTranscript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          currentTranscript += event.results[i][0].transcript;
        }
        setInput(prev => {
          // A bit of magic to replace the last words if it's interim, or just append. 
          // For simplicity, we just set the input to the transcript while listening
          // and append if there was existing text.
          return currentTranscript;
        });
      };

      recognition.onerror = (event) => {
        console.error('Speech recognition error', event.error);
        setIsListening(false);
        toast.error(`Microphone error: ${event.error}`);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
    }
  }, []);

  const toggleListening = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
    } else {
      if (recognitionRef.current) {
        setInput(''); // Clear input for fresh dictation
        recognitionRef.current.start();
        setIsListening(true);
        toast.info("Listening...");
      } else {
        toast.error("Speech recognition not supported in this browser.");
      }
    }
  };

  // Scroll to bottom on new messages
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const getRelativeTime = (timestamp) => {
    const diff = Date.now() - timestamp;
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins} mins ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours} hours ago`;
    const days = Math.floor(hours / 24);
    return `${days} day${days > 1 ? 's' : ''} ago`;
  };

  const filteredChats = allChats.filter(chat => 
    chat.title.toLowerCase().includes(historySearch.toLowerCase())
  );

  useEffect(() => {
    setSelectedIndex(0);
  }, [historySearch]);

  const handleHistoryKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => (prev < filteredChats.length - 1 ? prev + 1 : prev));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => (prev > 0 ? prev - 1 : prev));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filteredChats[selectedIndex]) {
        loadChat(filteredChats[selectedIndex].id);
        setShowHistory(false);
      }
    } else if (e.key === 'Escape') {
      setShowHistory(false);
    }
  };

  // Save to localStorage whenever messages change
  useEffect(() => {
    if (messages.length === 0) return;

    setAllChats(prevChats => {
      let updatedChats = [...prevChats];
      const existingIdx = updatedChats.findIndex(c => c.id === currentChatId);

      const chatObj = {
        id: currentChatId,
        title: messages.find(m => m.role === 'user')?.content.substring(0, 30) + '...' || 'New Conversation',
        messages: messages.slice(-20).map(msg => { // keep max 20 messages per convo
          const { images, ...rest } = msg;
          return rest;
        })
      };

      if (existingIdx >= 0) {
        updatedChats[existingIdx] = chatObj;
      } else {
        updatedChats.unshift(chatObj);
      }

      updatedChats = updatedChats.slice(0, 5); // Keep last 5 conversations
      saveAllChats(updatedChats);
      return updatedChats;
    });
  }, [messages, currentChatId]);

  const handleNewChat = () => {
    if (messages.length > 0) {
      setCurrentChatId(Date.now());
      setMessages([]);
    }
  };

  const loadChat = (chatId) => {
    const chat = allChats.find(c => c.id === chatId);
    if (chat) {
      setCurrentChatId(chat.id);
      setMessages(chat.messages);
      setShowHistory(false);
    }
  };

  const handleDeleteChat = (e, chatId) => {
    e.stopPropagation();
    setAllChats(prev => {
      const updated = prev.filter(c => c.id !== chatId);
      saveAllChats(updated);

      // If we deleted the currently active chat
      if (currentChatId === chatId) {
        if (updated.length > 0) {
          setCurrentChatId(updated[0].id);
          setMessages(updated[0].messages);
        } else {
          setCurrentChatId(Date.now());
          setMessages([]);
        }
      }
      return updated;
    });
  };

  // Extract code blocks and apply them to workspace files
  const applyCodeToFiles = (aiText) => {
    // Pattern 1: ```lang\n// filename.ext\n...code...\n```
    // Pattern 2: ```lang\n<!-- filename.ext -->\n...code...\n```
    // Pattern 3: ```lang\n/* filename.ext */\n...code...\n```
    // Pattern 4: No filename → apply to active file
    const codeBlockRegex = /```(\w+)?\n([\s\S]*?)```/g;
    let match;
    let appliedCount = 0;

    while ((match = codeBlockRegex.exec(aiText)) !== null) {
      const fullCode = match[2];
      if (!fullCode.trim()) continue;

      // Try to extract filename from the first line of code
      let fileName = null;
      let codeToApply = fullCode;

      const firstLine = fullCode.split('\n')[0].trim();

      // Match: // folder/filename.ext  or  /* filename.ext */  or  <!-- filename.ext -->
      const fnMatch = firstLine.match(
        /^(?:\/\/|\/\*|<!--)\s*([\w/][\w./-]*\.[\w]+)\s*(?:\*\/|-->)?$/
      );
      if (fnMatch) {
        fileName = fnMatch[1];
        // Remove the filename comment line from code
        codeToApply = fullCode.split('\n').slice(1).join('\n');
      }

      // Also try: file: folder/filename.ext or filename: filename.ext
      if (!fileName) {
        const fnMatch2 = firstLine.match(/^(?:file:|filename:)\s*([\w/][\w./-]*\.[\w]+)\s*$/i);
        if (fnMatch2) {
          fileName = fnMatch2[1];
          codeToApply = fullCode.split('\n').slice(1).join('\n');
        }
      }

      const trimmedCode = codeToApply.trim();
      if (!trimmedCode) continue;

      if (fileName) {
        // Resolve path and create folders if needed
        const parts = fileName.split('/');
        const actualFileName = parts.pop();
        let currentParentId = null;

        for (const part of parts) {
          const storeFiles = useWorkspaceStore.getState().files;
          let folder = storeFiles.find(f => f.name === part && f.type === 'folder' && f.parentId === currentParentId);
          if (!folder) {
            currentParentId = useWorkspaceStore.getState().createNode(part, 'folder', currentParentId);
          } else {
            currentParentId = folder.id;
          }
        }

        const storeFiles = useWorkspaceStore.getState().files;
        let targetFile = storeFiles.find(f => f.name === actualFileName && f.type !== 'folder' && f.parentId === currentParentId);

        if (!targetFile) {
          // Auto-create missing file!
          const newId = useWorkspaceStore.getState().createNode(actualFileName, 'file', currentParentId, trimmedCode);
          appliedCount++;
          // Give it a tiny delay so the store can process creation before we try to open it
          setTimeout(() => {
            useWorkspaceStore.getState().openTab(newId);
          }, 50);
        } else {
          useWorkspaceStore.getState().updateNodeContent(targetFile.id, trimmedCode);
          appliedCount++;
          // If this is the currently open file, also update Monaco editor
          if (targetFile.id === activeFileId && window.setMonacoCode) {
            setTimeout(() => window.setMonacoCode(trimmedCode), 100);
          }
        }
      } else if (activeFileId && appliedCount === 0) {
        // No filename specified → apply to active file
        useWorkspaceStore.getState().updateNodeContent(activeFileId, trimmedCode);
        if (window.setMonacoCode) {
          setTimeout(() => window.setMonacoCode(trimmedCode), 100);
        }
        appliedCount++;
      }
    }

    return appliedCount;
  };

  const handleFileSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) { // 10MB limit
      toast.error('File size should be less than 10MB');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      // Determine if image or document
      const isText = !file.type.startsWith('image/') && !file.type.includes('pdf');

      setAttachments([...attachments, {
        data: event.target.result,
        type: isText ? 'text/plain' : (file.type || 'application/octet-stream'),
        name: file.name,
        isImage: file.type.startsWith('image/')
      }]);
    };

    if (!file.type.startsWith('image/') && !file.type.includes('pdf')) {
      reader.readAsText(file); // read text files as text
    } else {
      reader.readAsDataURL(file);
    }

    e.target.value = ''; // Reset input
  };

  const removeAttachment = (index) => {
    setAttachments(attachments.filter((_, i) => i !== index));
  };

  const handleSend = async () => {
    if ((!input.trim() && attachments.length === 0) || isLoading) return;

    let textContent = input || 'See attached file(s)';
    let inlineImages = [];

    if (attachments.length > 0) {
      for (const att of attachments) {
        if (att.type === 'text/plain') {
          textContent += `\n\n--- Attached File: ${att.name} ---\n${att.data}\n-------------------`;
        } else {
          inlineImages.push({
            inlineData: {
              data: att.data.split(',')[1],
              mimeType: att.type
            }
          });
        }
      }
    }

    let userMessage = { role: 'user', content: textContent };
    if (inlineImages.length > 0) {
      userMessage.images = inlineImages;
    }

    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    setInput('');
    setAttachments([]);
    setIsLoading(true);

    try {
      const response = await fetch('http://localhost:5000/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          messages: newMessages,
          workspaceContext: { files, activeFileId },
          modelName: selectedModel.id
        })
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || 'Network response was not ok');
      }

      const data = await response.json();
      const aiText = data.text;
      const updatedMsgs = [...newMessages, { role: 'model', content: aiText }];
      setMessages(updatedMsgs);

      // Auto-apply code blocks to files
      if (isAuto) {
        const count = applyCodeToFiles(aiText);
        if (count > 0) {
          toast.success(`Code applied to ${count} file(s)! ⚡`);
        }
      }
    } catch (error) {
      console.error("AI Chat Error:", error);
      toast.error(error.message || 'Could not connect to AI. Check API Key.');
      setMessages([...newMessages, { role: 'model', content: `**Error**: ${error.message}` }]);
    } finally {
      setIsLoading(false);
    }
  };

  // Manual apply handler for code blocks
  const handleManualApply = (codeString) => {
    if (!activeFileId) {
      toast.error("Please open a file first.");
      return;
    }
    useWorkspaceStore.getState().updateNodeContent(activeFileId, codeString);
    if (window.setMonacoCode) {
      setTimeout(() => window.setMonacoCode(codeString), 100);
    }
    toast.success("Code applied to active file!");
  };

  return (
    <div className="flex flex-col h-full bg-[#1e1e1e] text-[#cccccc] font-sans text-[13px] relative">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 select-none shrink-0 border-b border-[#2d2d2d]">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-[#e5e5e5] text-sm">Code-Pilot Agent</span>
        </div>
        <div className="flex items-center gap-3 text-gray-400">
          <div className="relative flex items-center justify-center">
            <button
              onClick={() => { setShowHistory(!showHistory); setHistorySearch(''); }}
              className={`transition-colors p-1 rounded hover:bg-[#333] ${showHistory ? 'text-white bg-[#333]' : 'hover:text-white'}`}
              title="History (Ctrl+H)"
            >
              <Clock size={16} />
            </button>
            {showHistory && (
              <div className="fixed inset-0 z-[9999] flex items-start justify-center pt-[10vh] bg-black/40 backdrop-blur-sm" onClick={() => setShowHistory(false)}>
                <div 
                  className="w-[600px] max-w-[95vw] bg-[#1e1e1e] border border-[#333] shadow-2xl rounded-xl overflow-hidden flex flex-col"
                  onClick={e => e.stopPropagation()}
                >
                  <div className="p-3 border-b border-[#2d2d2d] bg-[#1e1e1e]">
                    <input
                      autoFocus
                      type="text"
                      placeholder="Search all convos..."
                      value={historySearch}
                      onChange={e => setHistorySearch(e.target.value)}
                      onKeyDown={handleHistoryKeyDown}
                      className="w-full bg-[#2d2d2d] text-white text-[13px] px-3 py-2 rounded-lg outline-none border border-transparent focus:border-[#4d4d4d] transition-colors"
                    />
                  </div>
                  
                  <div className="max-h-[50vh] overflow-y-auto overflow-x-hidden p-2">
                    {filteredChats.length === 0 ? (
                      <div className="px-4 py-8 flex flex-col items-center justify-center text-gray-500 gap-2">
                        <Clock size={20} className="opacity-50" />
                        <span className="text-xs">No conversations found</span>
                      </div>
                    ) : (
                      <>
                        {filteredChats.some(c => c.id === currentChatId) && (
                          <div className="mb-2">
                            <div className="px-3 py-1.5 text-[10px] font-bold text-gray-500 uppercase tracking-wider">Current</div>
                            {filteredChats.filter(c => c.id === currentChatId).map(chat => (
                              <div
                                key={chat.id}
                                onClick={() => { loadChat(chat.id); setShowHistory(false); }}
                                onMouseEnter={() => setSelectedIndex(filteredChats.findIndex(c => c.id === chat.id))}
                                className={`mx-1 px-3 py-2.5 rounded-lg text-[13px] cursor-pointer group flex items-center justify-between transition-colors ${selectedIndex === filteredChats.findIndex(c => c.id === chat.id) ? 'bg-[#2a2d2e] text-white' : 'text-[#cccccc] hover:bg-[#2a2d2e]'}`}
                              >
                                <span className="font-medium truncate pr-4">{chat.title}</span>
                                <div className="flex items-center gap-3 shrink-0">
                                  <span className="text-[11px] text-gray-500">{getRelativeTime(chat.id)}</span>
                                  <button
                                    onClick={(e) => { e.stopPropagation(); handleDeleteChat(e, chat.id); }}
                                    className="opacity-0 group-hover:opacity-100 text-gray-500 hover:text-red-400 p-1 rounded hover:bg-black/20 transition-all shrink-0"
                                    title="Delete chat"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                        
                        {filteredChats.some(c => c.id !== currentChatId) && (
                          <div>
                            <div className="px-3 py-1.5 text-[10px] font-bold text-gray-500 uppercase tracking-wider">Recent</div>
                            {filteredChats.filter(c => c.id !== currentChatId).map(chat => {
                              const globalIdx = filteredChats.findIndex(c => c.id === chat.id);
                              return (
                                <div
                                  key={chat.id}
                                  onClick={() => { loadChat(chat.id); setShowHistory(false); }}
                                  onMouseEnter={() => setSelectedIndex(globalIdx)}
                                  className={`mx-1 px-3 py-2.5 rounded-lg text-[13px] cursor-pointer group flex items-center justify-between transition-colors ${selectedIndex === globalIdx ? 'bg-[#2a2d2e] text-white' : 'text-[#cccccc] hover:bg-[#2a2d2e]'}`}
                                >
                                  <div className="flex items-center gap-2 truncate pr-4">
                                    <span className="font-medium truncate">{chat.title}</span>
                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-medium bg-[#333] text-gray-400">Intern</span>
                                  </div>
                                  <div className="flex items-center gap-3 shrink-0">
                                    <span className="text-[11px] text-gray-500">{getRelativeTime(chat.id)}</span>
                                    <button
                                      onClick={(e) => { e.stopPropagation(); handleDeleteChat(e, chat.id); }}
                                      className="opacity-0 group-hover:opacity-100 text-gray-500 hover:text-red-400 p-1 rounded hover:bg-black/20 transition-all shrink-0"
                                      title="Delete chat"
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                  <div className="p-2 border-t border-[#2d2d2d] bg-[#1a1a1a] flex items-center justify-between text-[11px] text-gray-500">
                    <div className="flex items-center gap-2">
                      <span className="flex items-center gap-1"><span className="bg-[#333] px-1 rounded">↑</span><span className="bg-[#333] px-1 rounded">↓</span> to navigate</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="bg-[#333] px-1.5 rounded">↵</span> to select
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
          <button
            onClick={handleNewChat}
            className="hover:text-white hover:bg-[#333] p-1 rounded transition-colors"
            title="New Chat"
          >
            <Plus size={16} />
          </button>
          <button
            onClick={onClose}
            className="hover:text-white hover:bg-red-500 p-1 rounded transition-colors"
            title="Close (Ctrl+L)"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-6 scroll-smooth">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full opacity-80">
            <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-[#007fd4] to-purple-600 flex items-center justify-center mb-6 shadow-xl shadow-[#007fd4]/20">
              <Sparkles size={32} className="text-white" />
            </div>
            <h2 className="text-xl font-medium text-white mb-2 tracking-wide">How can I help you?</h2>
            <p className="text-sm text-gray-400 max-w-[250px] text-center leading-relaxed">I can write code, debug issues, or explain concepts. I'll read your active files automatically.</p>
          </div>
        ) : (
          <div className="w-full flex flex-col space-y-6">
            {messages.map((msg, idx) => (
              <div key={idx} className={`flex gap-4 ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}>
                {/* Avatar */}
                <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 shadow-md ${
                  msg.role === 'user' ? 'bg-[#007fd4]' : 'bg-transparent border border-[#333]'
                }`}>
                  {msg.role === 'user' ? <User size={16} className="text-white"/> : <Sparkles size={16} className="text-[#007fd4]"/>}
                </div>
                
                {/* Bubble */}
                <div className={`max-w-[85%] text-[14px] leading-relaxed ${msg.role === 'user' ? 'bg-[#2d2d2d] text-white px-4 py-3 rounded-2xl rounded-tr-sm' : 'text-[#e5e5e5] mt-1'}`}>
                  {msg.role === 'user' ? (
                    <div className="flex flex-col gap-2">
                      {msg.images && msg.images.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {msg.images.map((img, i) => (
                            <img
                              key={i}
                              src={`data:${img.inlineData.mimeType};base64,${img.inlineData.data}`}
                              alt="Attachment"
                              className="max-w-[200px] max-h-[200px] rounded-lg object-cover shadow border border-[#444]"
                            />
                          ))}
                        </div>
                      )}
                      {msg.content && <span className="whitespace-pre-wrap">{msg.content}</span>}
                    </div>
                  ) : (
                    <ReactMarkdown
                      components={{
                        p: ({ node, ...props }) => <p className="mb-4 last:mb-0" {...props} />,
                        h1: ({ node, ...props }) => <h1 className="text-lg font-bold mb-3 mt-4 text-white" {...props} />,
                        h2: ({ node, ...props }) => <h2 className="text-base font-bold mb-3 mt-4 text-white" {...props} />,
                        h3: ({ node, ...props }) => <h3 className="text-sm font-bold mb-2 mt-3 text-white" {...props} />,
                        ul: ({ node, ...props }) => <ul className="list-disc pl-5 mb-4 space-y-1" {...props} />,
                        ol: ({ node, ...props }) => <ol className="list-decimal pl-5 mb-4 space-y-1" {...props} />,
                        li: ({ node, ...props }) => <li className="text-[#cccccc]" {...props} />,
                        a: ({ node, ...props }) => <a className="text-[#007fd4] hover:underline" target="_blank" {...props} />,
                        strong: ({ node, ...props }) => <strong className="text-white font-semibold" {...props} />,
                        code({ node, inline, className, children, ...props }) {
                          const match = /language-(\w+)/.exec(className || '');
                          const codeString = String(children).replace(/\n$/, '');
                          return !inline ? (
                            <div className="relative group my-4 rounded-xl overflow-hidden border border-[#3c3c3c] shadow-md bg-[#1e1e1e]">
                              <div className="flex items-center justify-between px-4 py-2 bg-[#2d2d2d] border-b border-[#3c3c3c]">
                                <span className="text-[11px] text-gray-300 font-mono uppercase tracking-wider">{match ? match[1] : 'code'}</span>
                                <div className="flex gap-2 items-center">
                                  <button
                                    onClick={() => {
                                      navigator.clipboard.writeText(codeString);
                                      toast.success("Copied!");
                                    }}
                                    className="text-gray-400 hover:text-white text-[11px] font-medium px-2 py-1 rounded transition-colors"
                                  >
                                    Copy
                                  </button>
                                  {!isAuto && (
                                    <button
                                      onClick={() => handleManualApply(codeString)}
                                      className="bg-[#007fd4] hover:bg-blue-500 text-white text-[11px] font-medium px-3 py-1 rounded-md transition-all shadow-sm"
                                    >
                                      Apply
                                    </button>
                                  )}
                                </div>
                              </div>
                              <SyntaxHighlighter
                                style={vscDarkPlus}
                                language={match ? match[1] : 'javascript'}
                                PreTag="div"
                                customStyle={{ margin: 0, background: 'transparent', fontSize: '13px', padding: '16px', lineHeight: '1.5' }}
                                {...props}
                              >
                                {codeString}
                              </SyntaxHighlighter>
                            </div>
                          ) : (
                            <code className="bg-[#2d2d2d] text-[#ce9178] px-1.5 py-0.5 rounded text-[13px] font-mono border border-[#3c3c3c]" {...props}>
                              {children}
                            </code>
                          );
                        }
                      }}
                    >
                      {msg.content}
                    </ReactMarkdown>
                  )}
                </div>
              </div>
            ))}
            {isLoading && (
              <div className="flex items-start gap-4">
                <div className="w-8 h-8 rounded-full border border-[#333] flex items-center justify-center shrink-0">
                   <Sparkles size={16} className="text-[#007fd4] animate-pulse"/>
                </div>
                <div className="text-gray-400 flex items-center gap-2 mt-1.5 text-sm">
                  <Loader2 size={16} className="animate-spin text-[#007fd4]" /> Generating...
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>
        )}
      </div>

      {/* Input Area - Gemini Style */}
      <div className="p-4 bg-gradient-to-t from-[#1e1e1e] to-transparent shrink-0">
        <div className="max-w-[800px] mx-auto">
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-3">
              {attachments.map((file, idx) => (
                <div key={idx} className="relative group flex items-center gap-2 bg-[#2d2d2d] border border-[#444] px-3 py-1.5 rounded-lg text-xs text-white shadow-sm">
                  {file.isImage ? (
                    <img src={file.data} alt="Preview" className="w-6 h-6 object-cover rounded" />
                  ) : (
                    <Paperclip size={14} className="text-gray-400" />
                  )}
                  <span className="max-w-[120px] truncate">{file.name}</span>
                  <button
                    onClick={() => removeAttachment(idx)}
                    className="absolute -top-1.5 -right-1.5 bg-[#444] hover:bg-red-500 text-white rounded-full p-0.5 transition-colors shadow-md"
                  >
                    <X size={10} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="relative bg-[#1e1e1e] border border-[#333] rounded-lg flex flex-col focus-within:border-[#555] transition-colors shadow-sm">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(e.target.scrollHeight, 200)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder="Ask anything, @ to mention, / for actions"
              className="w-full bg-transparent text-[#cccccc] placeholder-gray-500 px-3 pt-3 pb-12 resize-none outline-none text-[13px] leading-relaxed"
              rows={1}
              style={{ minHeight: '60px', maxHeight: '200px' }}
            />
            
            <div className="absolute bottom-1.5 left-2 right-2 flex justify-between items-center">
              <div className="flex gap-1 items-center">
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileSelect}
                  className="hidden"
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="p-1 text-gray-400 hover:text-white rounded hover:bg-white/5 transition-colors"
                  title="Upload attachment"
                >
                  <Plus size={16} />
                </button>
                <div className="relative">
                  <button
                    onClick={() => setShowModelSelect(!showModelSelect)}
                    className={`flex items-center gap-1 text-[11.5px] px-2 py-1 rounded transition-colors ${showModelSelect ? 'text-gray-200 bg-white/5' : 'text-gray-500 hover:text-gray-300'}`}
                  >
                    {selectedModel.name} 
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`transition-transform duration-200 ${showModelSelect ? 'rotate-180' : ''}`}><path d="M18 15l-6-6-6 6"/></svg>
                  </button>
                  
                  {showModelSelect && (
                    <div className="absolute bottom-full left-0 mb-1.5 w-60 bg-[#252526] border border-[#333] rounded-md shadow-2xl overflow-hidden z-50 py-1 flex flex-col">
                      <div className="px-2.5 py-1 text-[10px] font-semibold text-[#777] uppercase tracking-wider">Model</div>
                      
                      {[
                        { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash', badge: 'Fast' },
                        { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro', badge: 'Smart' },
                        { id: 'qwen/qwen3-coder:free', name: 'Qwen 2.5 Coder', badge: 'Free' },
                        { id: 'deepseek/deepseek-v4-flash:free', name: 'DeepSeek Chat V3', badge: 'Free' },
                        { id: 'nvidia/nemotron-3-super-120b-a12b:free', name: 'Nvidia Nemotron', badge: 'Free' },
                        { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Image Preview' }
                      ].map((model, idx) => (
                        <button 
                          key={idx}
                          onClick={() => { setSelectedModel(model); setShowModelSelect(false); }}
                          className={`w-full text-left px-2.5 py-1.5 text-[12px] flex items-center gap-2 hover:bg-[#37373d] transition-colors ${selectedModel.name === model.name ? 'bg-[#37373d] text-white' : 'text-[#cccccc]'}`}
                        >
                          <span className="flex-1">{model.name}</span>
                          {model.badge && (
                            <span className="flex items-center gap-1 px-1.5 py-[1px] rounded bg-[#333] text-[9px] text-[#999] border border-[#444]">
                              {model.badge}
                              <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M12 16v-4"></path><path d="M12 8h.01"></path></svg>
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex gap-1.5 items-center pr-1">
                <button
                  onClick={toggleListening}
                  className={`p-1.5 rounded transition-colors ${
                    isListening ? 'bg-red-500/20 text-red-400' : 'text-gray-400 hover:text-white hover:bg-white/5'
                  }`}
                  title={isListening ? "Stop listening" : "Start voice input"}
                >
                  {isListening ? <MicOff size={16} /> : <Mic size={16} />}
                </button>
                <button
                  onClick={handleSend}
                  disabled={!input.trim() || isLoading}
                  className="p-1.5 rounded bg-transparent text-gray-400 hover:text-white hover:bg-white/5 disabled:opacity-50 transition-colors"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default AIChat
