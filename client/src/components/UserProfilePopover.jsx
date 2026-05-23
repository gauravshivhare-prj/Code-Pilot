import React, { useState, useRef } from 'react';
import { UserCircle, LogOut, Camera, Loader2 } from 'lucide-react';
import { toast } from 'react-toastify';

const UserProfilePopover = ({ user, onClose, onLogout, onUpdateUser }) => {
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef(null);

  if (!user) return null;

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      return toast.error('Please select a valid image file');
    }

    const formData = new FormData();
    formData.append('image', file);

    setIsUploading(true);
    try {
      const response = await fetch('http://localhost:5000/api/user/profile-pic', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${user.token}`
        },
        body: formData
      });

      if (!response.ok) {
        throw new Error('Failed to upload image');
      }

      const data = await response.json();
      onUpdateUser({ ...user, profilePic: data.profilePic });
      toast.success('Profile picture updated!');
    } catch (error) {
      toast.error(error.message);
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose}></div>
      <div className="absolute left-14 bottom-14 w-64 bg-[#252526] border border-[#333] shadow-2xl rounded-md z-50 overflow-hidden text-[#cccccc]">
        <div className="p-4 flex items-center gap-3 border-b border-[#333]">
          <div 
            className="w-12 h-12 rounded-full flex items-center justify-center text-lg font-bold text-white shadow-sm relative group overflow-hidden cursor-pointer"
            style={{ backgroundColor: user.profilePic ? 'transparent' : (user.color || '#007fd4') }}
            onClick={() => fileInputRef.current?.click()}
          >
            {user.profilePic ? (
              <img src={user.profilePic} alt={user.username} className="w-full h-full object-cover" />
            ) : (
              user.username.charAt(0).toUpperCase()
            )}
            
            <div className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
              {isUploading ? <Loader2 size={16} className="animate-spin text-white" /> : <Camera size={16} className="text-white" />}
            </div>
            
            <input 
              type="file" 
              ref={fileInputRef} 
              className="hidden" 
              accept="image/*" 
              onChange={handleUpload} 
            />
          </div>
          <div className="flex flex-col overflow-hidden">
            <span className="font-semibold text-white truncate">{user.username}</span>
            <span className="text-xs text-gray-400 truncate">{user.email || 'No email provided'}</span>
          </div>
        </div>
        
        <div className="p-2">
          <button 
            onClick={() => { onLogout(); onClose(); }}
            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-300 hover:bg-[#333] hover:text-white rounded transition-colors"
          >
            <LogOut size={16} />
            Sign Out
          </button>
        </div>
      </div>
    </>
  );
};

export default UserProfilePopover;
