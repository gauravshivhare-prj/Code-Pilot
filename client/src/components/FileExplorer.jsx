import React, { useState } from 'react';
import { useWorkspaceStore } from '../store/workspaceStore';
import { ChevronRight, ChevronDown, File, Folder, FolderPlus, FilePlus, Trash2, Edit2 } from 'lucide-react';

const FileNode = ({ node, level, onToggle, openFolders, selectedFolderId, requireAuth, handleDrop }) => {
  const { activeFileId, openTab, deleteNode, renameNode } = useWorkspaceStore();
  const isFolder = node.type === 'folder';
  const isOpen = openFolders[node.id];
  const isActive = activeFileId === node.id;
  const isSelected = selectedFolderId === node.id;
  const [isDragOver, setIsDragOver] = useState(false);

  const handleToggle = (e) => {
    e.stopPropagation();
    if (isFolder) {
      onToggle(node.id);
    } else {
      openTab(node.id);
    }
  };

  const handleCreateInline = (e, type) => {
    e.stopPropagation();
    requireAuth(() => {
      const name = prompt(`Enter new ${type} name inside ${node.name}:`);
      if (name) {
        useWorkspaceStore.getState().createNode(name, type, node.id);
        if (!isOpen) onToggle(node.id, true); // Auto-open folder
      }
    });
  };

  return (
    <div 
      draggable={true}
      onDragStart={(e) => {
        e.stopPropagation();
        e.dataTransfer.setData('text/plain', node.id);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (isFolder && !isDragOver) setIsDragOver(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragOver(false);
        const draggedId = e.dataTransfer.getData('text/plain');
        if (draggedId) {
          handleDrop(draggedId, node);
        }
      }}
      className={`flex items-center justify-between py-1 px-2 cursor-pointer group hover:bg-[#2a2d2e] transition-colors
        ${isActive && !isFolder ? 'bg-[#37373d] text-white' : ''} 
        ${isSelected && isFolder ? 'ring-1 ring-[#007fd4] bg-[#2a2d2e]' : 'text-[#cccccc]'}
        ${isDragOver ? 'bg-[#37373d] ring-1 ring-green-500/50' : ''}`}
      style={{ paddingLeft: `${level * 12 + 12}px` }}
      onClick={handleToggle}
    >
      <div className="flex items-center gap-1.5 truncate">
        {isFolder ? (
          <span className="text-gray-400">
            {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </span>
        ) : (
          <span className="w-[14px]"></span>
        )}
        <span className={isFolder ? 'text-[#dcb67a]' : 'text-[#519aba]'}>
          {isFolder ? <Folder size={14} fill="currentColor" /> : <File size={14} />}
        </span>
        <span className="text-sm truncate select-none">{node.name}</span>
      </div>
      <div className="opacity-0 group-hover:opacity-100 flex items-center gap-2">
        {isFolder && (
          <>
            <button onClick={(e) => handleCreateInline(e, 'file')} className="text-gray-500 hover:text-white" title="New File Here"><FilePlus size={12} /></button>
            <button onClick={(e) => handleCreateInline(e, 'folder')} className="text-gray-500 hover:text-white" title="New Folder Here"><FolderPlus size={12} /></button>
          </>
        )}
        <button 
          onClick={(e) => { 
            e.stopPropagation(); 
            requireAuth(() => {
              const newName = prompt(`Rename ${node.name} to:`, node.name);
              if (newName && newName !== node.name) {
                renameNode(node.id, newName);
              }
            }); 
          }} 
          className="text-gray-500 hover:text-white"
          title="Rename"
        >
          <Edit2 size={12} />
        </button>
        <button 
          onClick={(e) => { e.stopPropagation(); requireAuth(() => deleteNode(node.id)); }} 
          className="text-gray-500 hover:text-red-400"
          title="Delete"
        >
          <Trash2 size={12} />
        </button>
      </div>
    </div>
  );
};

const FileTree = ({ parentId, level, openFolders, onToggle, selectedFolderId, requireAuth, handleDrop }) => {
  const { files } = useWorkspaceStore();
  const children = files.filter(f => f.parentId === parentId).sort((a, b) => {
    if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return (
    <>
      {children.map(node => (
        <React.Fragment key={node.id}>
          <FileNode 
            node={node} 
            level={level} 
            onToggle={onToggle} 
            openFolders={openFolders} 
            selectedFolderId={selectedFolderId}
            requireAuth={requireAuth}
            handleDrop={handleDrop}
          />
          {node.type === 'folder' && openFolders[node.id] && (
            <FileTree 
              parentId={node.id} 
              level={level + 1} 
              openFolders={openFolders} 
              onToggle={onToggle} 
              selectedFolderId={selectedFolderId}
              requireAuth={requireAuth}
              handleDrop={handleDrop}
            />
          )}
        </React.Fragment>
      ))}
    </>
  );
};

const FileExplorer = ({ requireAuth }) => {
  const [openFolders, setOpenFolders] = useState({});
  const [selectedFolderId, setSelectedFolderId] = useState(null);
  const [isRootDragOver, setIsRootDragOver] = useState(false);
  const { createNode, moveNode } = useWorkspaceStore();

  const handleToggle = (id, forceOpen = false) => {
    setOpenFolders(prev => ({ ...prev, [id]: forceOpen ? true : !prev[id] }));
    setSelectedFolderId(id);
  };

  const handleDropToNode = (draggedId, targetNode) => {
    requireAuth(() => {
      const targetParentId = targetNode.type === 'folder' ? targetNode.id : targetNode.parentId;
      moveNode(draggedId, targetParentId);
      if (targetNode.type === 'folder' && !openFolders[targetNode.id]) {
        handleToggle(targetNode.id, true);
      }
    });
  };

  const handleRootDrop = (e) => {
    e.preventDefault();
    setIsRootDragOver(false);
    const draggedId = e.dataTransfer.getData('text/plain');
    if (draggedId) {
      requireAuth(() => {
        moveNode(draggedId, null);
      });
    }
  };

  const handleCreate = (type) => {
    requireAuth(() => {
      const name = prompt(`Enter ${type} name:`);
      if (name) {
        createNode(name, type, selectedFolderId);
      }
    });
  };

  const handleFileUpload = (e) => {
    requireAuth(() => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        createNode(file.name, 'file', selectedFolderId, ev.target.result);
      };
      if (file.type.startsWith('image/')) {
        reader.readAsDataURL(file);
      } else {
        reader.readAsText(file);
      }
    });
    e.target.value = ''; // Reset input
  };

  const handleFolderUpload = (e) => {
    requireAuth(() => {
      const files = Array.from(e.target.files);
      if (!files.length) return;

      const pathMap = { '': selectedFolderId };

      files.forEach(file => {
        const parts = file.webkitRelativePath.split('/');
        let currentPath = '';
        let parentId = selectedFolderId;

        // Create folders
        for (let i = 0; i < parts.length - 1; i++) {
          const folderName = parts[i];
          const newPath = currentPath ? `${currentPath}/${folderName}` : folderName;
          
          if (!pathMap[newPath]) {
            const newFolderId = createNode(folderName, 'folder', parentId);
            pathMap[newPath] = newFolderId;
            setOpenFolders(prev => ({ ...prev, [newFolderId]: true }));
          }
          parentId = pathMap[newPath];
          currentPath = newPath;
        }

        // Create file
        const fileName = parts[parts.length - 1];
        const reader = new FileReader();
        reader.onload = (ev) => {
          createNode(fileName, 'file', parentId, ev.target.result);
        };
        reader.readAsText(file);
      });
    });
    e.target.value = '';
  };

  return (
    <div className="flex flex-col h-full bg-[#252526] select-none">
      <div className="flex items-center justify-between px-4 py-2 text-xs font-bold text-[#bbbbbb] tracking-wider uppercase">
        <span>Explorer</span>
        <div className="flex gap-2">
          <button onClick={() => setSelectedFolderId(null)} className="hover:text-white" title="Root Folder">
            <Folder size={14} />
          </button>
          <button onClick={() => handleCreate('file')} className="hover:text-white" title="New File"><FilePlus size={14} /></button>
          <button onClick={() => handleCreate('folder')} className="hover:text-white" title="New Folder"><FolderPlus size={14} /></button>
        </div>
      </div>
      <div 
        className={`flex-1 overflow-y-auto overflow-x-hidden pt-2 transition-colors ${isRootDragOver ? 'bg-[#37373d]/50 ring-inset ring-2 ring-blue-500/30' : ''}`} 
        onClick={() => setSelectedFolderId(null)}
        onDragOver={(e) => { e.preventDefault(); setIsRootDragOver(true); }}
        onDragLeave={(e) => { e.preventDefault(); setIsRootDragOver(false); }}
        onDrop={handleRootDrop}
      >
        <FileTree 
          parentId={null} 
          level={0} 
          openFolders={openFolders} 
          onToggle={handleToggle} 
          selectedFolderId={selectedFolderId}
          requireAuth={requireAuth}
          handleDrop={handleDropToNode}
        />
      </div>
      <input type="file" id="global-file-upload" className="hidden" onChange={handleFileUpload} />
      <input type="file" id="global-folder-upload" className="hidden" webkitdirectory="" directory="" multiple onChange={handleFolderUpload} />
    </div>
  );
};

export default FileExplorer;
