import React, { useEffect, useState } from 'react';
import { useWorkspaceStore } from '../store/workspaceStore';
import { buildPreviewHtml } from '../utils/previewBuilder';

const HtmlPreview = () => {
  const [user, setUser] = useState(null);
  const { files, connectSync } = useWorkspaceStore();
  
  useEffect(() => {
    // Authenticate to get token
    const checkAuth = async () => {
      try {
        const res = await fetch('http://localhost:5000/api/auth/refresh', {
          method: 'POST',
          credentials: 'include'
        });
        if (res.ok) {
          const data = await res.json();
          setUser(data);
        } else {
          document.body.innerHTML = '<h2 style="font-family:sans-serif;padding:20px;">Unauthorized. Please login to Code-Pilot in another tab first.</h2>';
        }
      } catch (err) {
        console.error('Silent refresh failed:', err);
      }
    };
    checkAuth();
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    const roomPrefix = url.searchParams.get('room');
    if (user && user.token && roomPrefix) {
      connectSync(user.token, roomPrefix);
    }
  }, [user, connectSync]);

  const url = new URL(window.location.href);
  const fileId = url.searchParams.get('file');
  const targetFile = files.find(f => f.id === fileId);

  if (!user) return <div style={{padding: '20px', fontFamily: 'sans-serif'}}>Loading Preview...</div>;
  if (!targetFile) return <div style={{padding: '20px', fontFamily: 'sans-serif'}}>Connecting to workspace and fetching file...</div>;

  return (
    <iframe 
      title="Full Screen Preview"
      srcDoc={buildPreviewHtml(targetFile.content || '', files)}
      style={{ width: '100vw', height: '100vh', border: 'none', background: 'white', position: 'absolute', top: 0, left: 0 }}
      sandbox="allow-scripts allow-forms allow-popups allow-modals"
    />
  );
};

export default HtmlPreview;
