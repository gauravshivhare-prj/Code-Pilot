import React, { useState, useEffect, useRef } from 'react';
import { Sparkles, ArrowUp, Loader2, Plus, X, Clock, Paperclip } from 'lucide-react';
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

// Helper to load chat history from localStorage
const loadHistory = () => {
  const room = getRoomId();
  if (!room) return [];
  try {
    const saved = localStorage.getItem(`chat_${room}`);
    return saved ? JSON.parse(saved) : [];
  } catch { return []; }
};

// Helper to save chat history to localStorage
const saveHistory = (messages) => {
  const room = getRoomId();
  if (!room) return;
  // Keep last 20 messages (10 turns)
  const toSave = messages.slice(-20);
  localStorage.setItem(`chat_${room}`, JSON.stringify(toSave));
};

const AIChat = ({ token, onClose }) => {
  const [messages, setMessages] = useState(() => loadHistory());
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isAuto, setIsAuto] = useState(true);
  const { files, activeFileId } = useWorkspaceStore();
  const chatEndRef = useRef(null);
  const fileInputRef = useRef(null);

  // Scroll to bottom on new messages
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  // Save to localStorage whenever messages change
  useEffect(() => {
    saveHistory(messages);
  }, [messages]);

  const handleNewChat = () => {
    setMessages([]);
    const room = getRoomId();
    if (room) localStorage.removeItem(`chat_${room}`);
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

      // Match: // filename.ext  or  /* filename.ext */  or  <!-- filename.ext -->
      const fnMatch = firstLine.match(
        /^(?:\/\/|\/\*|<!--)\s*([\w][\w.-]*\.[\w]+)\s*(?:\*\/|-->)?$/
      );
      if (fnMatch) {
        fileName = fnMatch[1];
        // Remove the filename comment line from code
        codeToApply = fullCode.split('\n').slice(1).join('\n');
      }

      // Also try: file: filename.ext or filename: filename.ext
      if (!fileName) {
        const fnMatch2 = firstLine.match(/^(?:file:|filename:)\s*([\w][\w.-]*\.[\w]+)\s*$/i);
        if (fnMatch2) {
          fileName = fnMatch2[1];
          codeToApply = fullCode.split('\n').slice(1).join('\n');
        }
      }

      const trimmedCode = codeToApply.trim();
      if (!trimmedCode) continue;

      if (fileName) {
        // Find the file in workspace by name
        let targetFile = files.find(f => f.name === fileName && f.type !== 'folder');
        
        if (!targetFile) {
          // Auto-create missing file!
          const ext = fileName.split('.').pop();
          const newId = useWorkspaceStore.getState().createNode(fileName, 'file', null, trimmedCode);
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
          workspaceContext: { files, activeFileId }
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
    <div className="flex flex-col h-full bg-[#252526] text-[#cccccc] font-sans text-sm relative">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-[#333333] select-none shrink-0">
        <span className="font-medium text-[#e5e5e5] text-xs">AI Agent</span>
        <div className="flex items-center gap-3 text-gray-400">
          <button 
            onClick={handleNewChat} 
            className="hover:text-white transition-colors" 
            title="New Chat"
          >
            <Plus size={14} />
          </button>
          <button 
            onClick={onClose} 
            className="hover:text-white transition-colors" 
            title="Close (Ctrl+L)"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center px-4 mt-16 opacity-80">
            <Sparkles size={32} className="mb-4 text-[#cccccc]" />
            <h2 className="text-base font-medium text-white mb-2">Build with Agent</h2>
            <p className="text-xs text-gray-400 max-w-[220px]">Ask me to write code, debug, or build features. I can edit your files directly.</p>
          </div>
        ) : (
          <div className="w-full flex flex-col space-y-4 p-4">
            {messages.map((msg, idx) => (
              <div key={idx} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                {/* Role Label */}
                <span className="text-[10px] text-gray-500 mb-1 px-1">
                  {msg.role === 'user' ? 'You' : 'AI'}
                </span>
                <div className={`max-w-[95%] p-2.5 rounded-lg ${
                  msg.role === 'user' 
                    ? 'bg-[#37373d] text-white rounded-br-sm' 
                    : 'bg-[#1e1e1e] text-[#cccccc] w-full rounded-bl-sm'
                }`}>
                  <div className="text-[13px] leading-relaxed">
                    {msg.role === 'user' ? (
                      <div className="flex flex-col gap-2">
                        {msg.images && msg.images.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {msg.images.map((img, i) => (
                              <img 
                                key={i} 
                                src={`data:${img.inlineData.mimeType};base64,${img.inlineData.data}`} 
                                alt="Attachment" 
                                className="max-w-[150px] max-h-[150px] rounded-md object-contain bg-black/20"
                              />
                            ))}
                          </div>
                        )}
                        {msg.content && <span className="whitespace-pre-wrap">{msg.content}</span>}
                      </div>
                    ) : (
                      <ReactMarkdown
                        components={{
                          p: ({node, ...props}) => <p className="mb-2 leading-relaxed last:mb-0" {...props} />,
                          h1: ({node, ...props}) => <h1 className="text-base font-bold mb-2 mt-3 text-white" {...props} />,
                          h2: ({node, ...props}) => <h2 className="text-sm font-semibold mb-2 mt-3 text-white" {...props} />,
                          h3: ({node, ...props}) => <h3 className="text-sm font-semibold mb-1 mt-2 text-[#e5e5e5]" {...props} />,
                          ul: ({node, ...props}) => <ul className="list-disc pl-4 mb-2 space-y-0.5" {...props} />,
                          ol: ({node, ...props}) => <ol className="list-decimal pl-4 mb-2 space-y-0.5" {...props} />,
                          li: ({node, ...props}) => <li className="text-[#cccccc] text-[13px]" {...props} />,
                          a: ({node, ...props}) => <a className="text-[#007fd4] hover:underline" target="_blank" {...props} />,
                          strong: ({node, ...props}) => <strong className="text-white font-semibold" {...props} />,
                          code({ node, inline, className, children, ...props }) {
                            const match = /language-(\w+)/.exec(className || '');
                            const codeString = String(children).replace(/\n$/, '');
                            return !inline ? (
                              <div className="relative group mt-2 mb-3">
                                <div className="absolute right-2 top-2 flex gap-2 z-10 opacity-0 group-hover:opacity-100 transition-opacity">
                                  <button
                                    onClick={() => {
                                      navigator.clipboard.writeText(codeString);
                                      toast.success("Copied!");
                                    }}
                                    className="bg-[#333] text-white text-[10px] px-2 py-1 rounded hover:bg-[#444]"
                                  >
                                    Copy
                                  </button>
                                  {!isAuto && (
                                    <button
                                      onClick={() => handleManualApply(codeString)}
                                      className="bg-[#007fd4] text-white text-[10px] px-2 py-1 rounded hover:bg-[#0060a0]"
                                    >
                                      Apply
                                    </button>
                                  )}
                                </div>
                                <SyntaxHighlighter
                                  style={vscDarkPlus}
                                  language={match ? match[1] : 'javascript'}
                                  PreTag="div"
                                  customStyle={{ margin: 0, borderRadius: '6px', fontSize: '12px', padding: '12px' }}
                                  {...props}
                                >
                                  {codeString}
                                </SyntaxHighlighter>
                              </div>
                            ) : (
                              <code className="bg-[#1e1e1e] text-[#ce9178] px-1.5 py-0.5 rounded text-xs font-mono" {...props}>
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
              </div>
            ))}
            {isLoading && (
              <div className="flex items-start">
                <div className="text-gray-400 flex items-center gap-2 bg-[#1e1e1e] px-3 py-2 rounded-lg">
                  <Loader2 size={14} className="animate-spin" /> Thinking...
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>
        )}
      </div>

      {/* Input Area */}
      <div className="p-3 mt-auto shrink-0 bg-[#252526] z-10 border-t border-[#333333]">
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-2 pb-2 border-b border-[#3c3c3c]">
            {attachments.map((file, idx) => (
              <div key={idx} className="relative group flex items-center gap-2 bg-[#333] px-2 py-1 rounded text-xs text-white">
                {file.isImage ? (
                   <img src={file.data} alt="Preview" className="w-8 h-8 object-cover rounded-md border border-[#444]" />
                ) : (
                   <Paperclip size={12} className="text-[#007fd4]" />
                )}
                <span className="max-w-[100px] truncate">{file.name}</span>
                <button 
                  onClick={() => removeAttachment(idx)}
                  className="absolute -top-1.5 -right-1.5 bg-red-500 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <X size={10} />
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="bg-[#1e1e1e] border border-[#3c3c3c] rounded-lg focus-within:border-[#007fd4] flex flex-col p-2 transition-colors relative">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder="Ask AI to write or edit code..."
            className="w-full bg-transparent border-none outline-none resize-none text-[13px] text-[#cccccc] placeholder-gray-500 min-h-[40px] max-h-[120px]"
            rows={2}
          />
          <div className="flex justify-between items-center mt-1.5 border-t border-[#3c3c3c] pt-1.5">
            <div className="flex gap-2 text-xs text-gray-500 items-center">
              <input 
                type="file" 
                ref={fileInputRef} 
                onChange={handleFileSelect} 
                className="hidden" 
              />
              <button 
                onClick={() => fileInputRef.current?.click()} 
                className="flex items-center justify-center p-1.5 hover:bg-[#333] hover:text-white rounded transition-colors"
                title="Attach Files/Images"
              >
                <Paperclip size={14} />
              </button>
              <button 
                onClick={() => setIsAuto(!isAuto)} 
                className={`flex items-center gap-1 cursor-pointer transition-colors text-[11px] px-1.5 py-0.5 rounded ${isAuto ? 'text-[#007fd4] bg-[#007fd4]/10' : 'hover:text-white'}`}
              >
                Auto {isAuto ? '⚡' : '⚪'}
              </button>
            </div>
            <button 
              onClick={handleSend}
              disabled={(!input.trim() && attachments.length === 0) || isLoading}
              className="p-1.5 rounded bg-[#333333] hover:bg-[#444444] disabled:opacity-50 text-[#cccccc] transition-colors"
            >
              <ArrowUp size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AIChat;
