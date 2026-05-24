import React, { useState } from 'react';
import { Lock, Clock, AlertCircle } from 'lucide-react';
import { toast } from 'react-toastify';

const AccessGate = ({ workspaceInfo, token, roomPrefix }) => {
  const [isPending, setIsPending] = useState(workspaceInfo.isPending);
  const [isRequesting, setIsRequesting] = useState(false);

  const handleRequestAccess = async () => {
    setIsRequesting(true);
    try {
      const res = await fetch(`http://localhost:5000/api/workspaces/room/${roomPrefix}/request-access`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await res.json();
      if (res.ok) {
        setIsPending(true);
        toast.success('Access request sent!');
      } else {
        toast.error(data.error || 'Failed to send request');
      }
    } catch (err) {
      toast.error('Network error');
    } finally {
      setIsRequesting(false);
    }
  };

  if (workspaceInfo.access === 'banned') {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-[#1e1e1e] text-white">
        <AlertCircle size={64} className="text-red-500 mb-4" />
        <h1 className="text-2xl font-bold mb-2">Access Revoked</h1>
        <p className="text-gray-400">You have been banned from this workspace.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center h-screen bg-[#1e1e1e] text-white">
      <div className="bg-[#252526] p-8 rounded-lg shadow-xl max-w-md text-center border border-[#333]">
        <Lock size={48} className="mx-auto text-gray-400 mb-6" />
        <h1 className="text-2xl font-bold mb-2">Private Workspace</h1>
        <p className="text-gray-400 mb-8">
          This workspace belongs to <span className="text-[#e5e5e5] font-semibold">{workspaceInfo.ownerName}</span>. 
          You need permission to collaborate.
        </p>

        {isPending ? (
          <div className="bg-blue-900/30 text-blue-400 p-4 rounded flex flex-col items-center">
            <Clock size={24} className="mb-2" />
            <p className="font-medium">Request Pending</p>
            <p className="text-sm mt-1">Waiting for the owner to approve your request...</p>
          </div>
        ) : (
          <button
            onClick={handleRequestAccess}
            disabled={isRequesting}
            className="w-full bg-[#007fd4] hover:bg-[#006bb3] text-white font-medium py-3 px-4 rounded transition-colors disabled:opacity-50"
          >
            {isRequesting ? 'Sending Request...' : 'Request Access'}
          </button>
        )}
      </div>
    </div>
  );
};

export default AccessGate;
