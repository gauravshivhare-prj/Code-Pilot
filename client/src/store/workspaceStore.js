import { create } from 'zustand';
import { v4 as uuidv4 } from 'uuid';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';

export const useWorkspaceStore = create((set, get) => ({
  files: [], // Flat array: { id, name, type, parentId, content }
  activeFileId: null,
  openTabs: [],
  provider: null,
  ydoc: null,

  debouncedSaveToDB: (() => {
    let timeout;
    return (roomPrefix, token, files) => {
      clearTimeout(timeout);
      timeout = setTimeout(async () => {
        try {
          await fetch(`http://localhost:5000/api/workspaces/room/${roomPrefix}/files`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ files })
          });
        } catch (err) {
          console.error('Autosave failed', err);
        }
      }, 3000);
    };
  })(),

  connectSync: (token, roomPrefix) => {
    if (get().provider) return; // already connected

    const ydoc = new Y.Doc();
    const provider = new WebsocketProvider(
      'ws://localhost:5000',
      `workspace-${roomPrefix}`,
      ydoc,
      { params: { token } }
    );

    const yFiles = ydoc.getArray('files');

    // Listen for array changes and sync to Zustand + DB
    yFiles.observe(() => {
      const arr = yFiles.toArray();
      set({ files: arr });
      get().debouncedSaveToDB(roomPrefix, token, arr);
    });

    // Handle initial state from MongoDB
    provider.on('sync', async (isSynced) => {
      if (isSynced && yFiles.length === 0) {
        try {
          const res = await fetch(`http://localhost:5000/api/workspaces/room/${roomPrefix}`, {
            headers: { 'Authorization': `Bearer ${token}` }
          });
          if (res.ok) {
            const data = await res.json();
            if (data.files && data.files.length > 0 && yFiles.length === 0) {
              ydoc.transact(() => {
                yFiles.insert(0, data.files);
              });
            }
          }
        } catch (err) {
          console.error("Failed to load initial workspace", err);
        }
      }
    });

    set({ provider, ydoc, files: yFiles.toArray() });
  },

  setActiveFile: (id) => set({ activeFileId: id }),
  
  openTab: (id) => set((state) => {
    if (!state.openTabs.includes(id)) {
      return { openTabs: [...state.openTabs, id], activeFileId: id };
    }
    return { activeFileId: id };
  }),

  closeTab: (id) => set((state) => {
    const newTabs = state.openTabs.filter((tabId) => tabId !== id);
    let newActiveFileId = state.activeFileId;
    if (state.activeFileId === id) {
      newActiveFileId = newTabs.length > 0 ? newTabs[newTabs.length - 1] : null;
    }
    return { openTabs: newTabs, activeFileId: newActiveFileId };
  }),

  createNode: (name, type, parentId = null, content = '') => {
    const { ydoc } = get();
    if (!ydoc) return null;
    const yFiles = ydoc.getArray('files');
    const newId = uuidv4();
    const newNode = { id: newId, name, type, parentId, content };
    yFiles.push([newNode]);
    return newId;
  },

  deleteNode: (id) => {
    const { ydoc, files } = get();
    if (!ydoc) return;
    const yFiles = ydoc.getArray('files');
    
    // Recursive deletion function to find all children
    const getChildrenIds = (parentId) => {
      const children = files.filter(f => f.parentId === parentId);
      return children.reduce((acc, child) => [...acc, child.id, ...getChildrenIds(child.id)], []);
    };
    
    const idsToDelete = [id, ...getChildrenIds(id)];
    
    // We must recreate the array without the deleted nodes since Y.Array splice by index is tricky with filtered data
    const newFiles = files.filter(f => !idsToDelete.includes(f.id));
    yFiles.delete(0, yFiles.length);
    yFiles.insert(0, newFiles);

    // Update tabs if active file is deleted
    set((state) => {
      const newTabs = state.openTabs.filter(tabId => !idsToDelete.includes(tabId));
      let newActiveFileId = state.activeFileId;
      if (idsToDelete.includes(state.activeFileId)) {
        newActiveFileId = newTabs.length > 0 ? newTabs[newTabs.length - 1] : null;
      }
      return { openTabs: newTabs, activeFileId: newActiveFileId };
    });
  },

  renameNode: (id, newName) => {
    const { ydoc, files } = get();
    if (!ydoc) return;
    const yFiles = ydoc.getArray('files');
    const newFiles = files.map(f => f.id === id ? { ...f, name: newName } : f);
    yFiles.delete(0, yFiles.length);
    yFiles.insert(0, newFiles);
  },

  updateNodeContent: (id, newContent) => {
    const { ydoc, files } = get();
    if (!ydoc) return;
    const yFiles = ydoc.getArray('files');
    const newFiles = files.map(f => f.id === id ? { ...f, content: newContent } : f);
    yFiles.delete(0, yFiles.length);
    yFiles.insert(0, newFiles);
  }
}));
