import React, { useRef, useEffect, useState } from 'react';
import Editor from '@monaco-editor/react';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { MonacoBinding } from 'y-monaco';

import { useWorkspaceStore } from '../store/workspaceStore';

const CollaborativeEditor = ({ roomName = 'codep-default-room', user }) => {
  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  const [provider, setProvider] = useState(null);
  const files = useWorkspaceStore((s) => s.files);
  const activeFileId = useWorkspaceStore((s) => s.activeFileId);
  
  const activeFile = files.find(f => f.id === activeFileId);
  
  const getLanguage = (filename) => {
    if (!filename) return 'javascript';
    if (filename.endsWith('.html')) return 'html';
    if (filename.endsWith('.css')) return 'css';
    if (filename.endsWith('.json')) return 'json';
    if (filename.endsWith('.ts') || filename.endsWith('.tsx')) return 'typescript';
    if (filename.endsWith('.py')) return 'python';
    if (filename.endsWith('.java')) return 'java';
    if (filename.endsWith('.cpp') || filename.endsWith('.cc')) return 'cpp';
    return 'javascript';
  };
  
  const language = getLanguage(activeFile?.name);

  function handleEditorDidMount(editor, monaco) {
    editorRef.current = editor;
    monacoRef.current = monaco;

    // Expose for debugging
    window.__monacoEditor = editor;
    window.__monacoInstance = monaco;
    window.__workspaceStore = useWorkspaceStore;

    // Apply current settings on mount
    const currentSettings = useWorkspaceStore.getState().editorSettings;
    editor.updateOptions({
      fontSize: currentSettings.fontSize || 14,
      wordWrap: currentSettings.wordWrap || 'on',
      tabSize: currentSettings.tabSize || 2,
    });
    monaco.editor.setTheme(currentSettings.theme || 'vs-dark');

    // Subscribe to store changes directly (bypasses React rendering entirely)
    const unsubscribe = useWorkspaceStore.subscribe((state, prevState) => {
      const s = state.editorSettings;
      const ps = prevState.editorSettings;
      if (s !== ps) {
        console.log('[CollabEditor] Store changed! Old:', ps, 'New:', s);
        editor.updateOptions({
          fontSize: s.fontSize || 14,
          wordWrap: s.wordWrap || 'on',
          tabSize: s.tabSize || 2,
        });
        monaco.editor.setTheme(s.theme || 'vs-dark');
        console.log('[CollabEditor] Applied theme:', s.theme, 'fontSize:', s.fontSize);
      }
    });

    // Store unsubscribe for cleanup
    window.__settingsUnsubscribe = unsubscribe;

    // Bind to window for ExecutionTerminal and AI integration
    window.getMonacoCode = () => editor.getValue();
    window.setMonacoCode = (code) => editor.setValue(code);
    window.editorUndo = () => editor.trigger('', 'undo');
    window.editorRedo = () => editor.trigger('', 'redo');

    // Initialize Yjs
    const ydoc = new Y.Doc();
    
    // Connect to Yjs Websocket server
    const wsProvider = new WebsocketProvider(
      'ws://localhost:5000',
      roomName,
      ydoc,
      { params: { token: user.token } }
    );

    // Set Awareness for cursor colors and names
    wsProvider.awareness.setLocalStateField('user', {
      name: user.username,
      color: user.color || '#007fd4'
    });

    setProvider(wsProvider);

    const type = ydoc.getText('monaco');

    // Initialize content from workspace store if this is a fresh collaboration room
    wsProvider.on('sync', (isSynced) => {
      if (isSynced && type.toString() === '') {
        const currentFile = useWorkspaceStore.getState().files.find(f => f.id === activeFileId);
        if (currentFile && currentFile.content) {
          type.insert(0, currentFile.content);
        }
      }
    });

    // Sync back to workspaceStore so files array is updated (debounced to avoid performance issues)
    let syncTimeout;
    type.observe(() => {
      clearTimeout(syncTimeout);
      syncTimeout = setTimeout(() => {
        const currentContent = type.toString();
        const storeFiles = useWorkspaceStore.getState().files;
        const currentFile = storeFiles.find(f => f.id === activeFileId);
        if (currentFile && currentFile.content !== currentContent) {
          useWorkspaceStore.getState().updateNodeContent(activeFileId, currentContent);
        }
      }, 1000);
    });

    // Bind Yjs to Monaco
    const binding = new MonacoBinding(
      type,
      editor.getModel(),
      new Set([editor]),
      wsProvider.awareness
    );

    // Inject dynamic CSS for cursors
    const updateCursorStyles = () => {
      const styleId = 'yjs-cursor-styles';
      let styleEl = document.getElementById(styleId);
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = styleId;
        document.head.appendChild(styleEl);
      }

      const states = wsProvider.awareness.getStates();
      let css = '';
      states.forEach((state, clientId) => {
        if (state.user && state.user.name) {
          const color = state.user.color || '#007fd4';
          css += `
            .yRemoteSelection-${clientId} { background-color: ${color}44 !important; }
            .yRemoteSelectionHead-${clientId} { border-left-color: ${color} !important; }
            .yRemoteSelectionHead-${clientId}::after {
              content: '${state.user.name}';
              position: absolute;
              top: 0;
              left: 4px;
              padding: 0 4px;
              background-color: ${color};
              color: white;
              font-size: 10px;
              font-family: sans-serif;
              border-radius: 0 4px 4px 0;
              white-space: nowrap;
              pointer-events: none;
              z-index: 50;
            }
          `;
        }
      });
      styleEl.textContent = css;
    };

    wsProvider.awareness.on('change', updateCursorStyles);
    updateCursorStyles();

    // Clean up on unmount
    return () => {
      unsubscribe();
      clearTimeout(syncTimeout);
      binding.destroy();
      wsProvider.destroy();
      ydoc.destroy();
      delete window.getMonacoCode;
      delete window.setMonacoCode;
      delete window.editorUndo;
      delete window.editorRedo;
      delete window.__monacoEditor;
      delete window.__monacoInstance;
      delete window.__workspaceStore;
      delete window.__settingsUnsubscribe;
      const styleEl = document.getElementById('yjs-cursor-styles');
      if (styleEl) styleEl.remove();
    };
  }

  useEffect(() => {
    return () => {
      if (provider) {
        provider.destroy();
      }
    };
  }, [provider]);

  return (
    <div className="w-full h-full relative">
      <Editor
        height="100%"
        language={language}
        theme="vs-dark"
        options={{
          minimap: { enabled: false },
          fontSize: 14,
          wordWrap: 'on',
          tabSize: 2,
          scrollBeyondLastLine: false,
          smoothScrolling: true,
          cursorBlinking: 'smooth',
          cursorSmoothCaretAnimation: 'on',
          formatOnPaste: true,
        }}
        onMount={handleEditorDidMount}
      />
    </div>
  );
};

export default CollaborativeEditor;
