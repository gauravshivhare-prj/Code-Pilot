import { useState, useEffect, useRef } from 'react';
import { toast } from 'react-toastify';

const useWebRTC = (socket, roomId, userId) => {
  const [isInCall, setIsInCall] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [activePeers, setActivePeers] = useState([]); // List of users in call
  const peersRef = useRef({}); // userId -> RTCPeerConnection
  const localStreamRef = useRef(null);
  const remoteAudioRefs = useRef({});

  useEffect(() => {
    if (!socket) return;

    socket.on('user-joined-voice', async ({ userId: newUserId, username }) => {
      toast.info(`📞 ${username} joined the voice call`);
      setActivePeers(prev => {
        if (!prev.find(p => p.id === newUserId)) {
          return [...prev, { id: newUserId, name: username }];
        }
        return prev;
      });
      
      // We are the caller (existing user creates offer for new user)
      if (isInCall && localStreamRef.current) {
        const peer = createPeer(newUserId, true, localStreamRef.current);
        peersRef.current[newUserId] = peer;
      }
    });

    socket.on('user-left-voice', ({ userId: leftUserId }) => {
      setActivePeers(prev => prev.filter(p => p.id !== leftUserId));
      if (peersRef.current[leftUserId]) {
        peersRef.current[leftUserId].close();
        delete peersRef.current[leftUserId];
      }
      if (remoteAudioRefs.current[leftUserId]) {
        remoteAudioRefs.current[leftUserId].srcObject = null;
        delete remoteAudioRefs.current[leftUserId];
      }
    });

    socket.on('webrtc-offer', async ({ callerId, callerName, offer }) => {
      if (!isInCall) return; // Ignore if we haven't joined
      
      setActivePeers(prev => {
        if (!prev.find(p => p.id === callerId)) {
          return [...prev, { id: callerId, name: callerName }];
        }
        return prev;
      });

      const peer = createPeer(callerId, false, localStreamRef.current);
      peersRef.current[callerId] = peer;
      
      await peer.setRemoteDescription(new RTCSessionDescription(offer));
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      
      socket.emit('webrtc-answer', { targetUserId: callerId, answer });
    });

    socket.on('webrtc-answer', async ({ responderId, answer }) => {
      const peer = peersRef.current[responderId];
      if (peer) {
        await peer.setRemoteDescription(new RTCSessionDescription(answer));
      }
    });

    socket.on('webrtc-ice-candidate', async ({ senderId, candidate }) => {
      const peer = peersRef.current[senderId];
      if (peer) {
        try {
          await peer.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (e) {
          console.error('Error adding received ice candidate', e);
        }
      }
    });

    return () => {
      socket.off('user-joined-voice');
      socket.off('user-left-voice');
      socket.off('webrtc-offer');
      socket.off('webrtc-answer');
      socket.off('webrtc-ice-candidate');
    };
  }, [socket, isInCall]);

  const createPeer = (targetUserId, isInitiator, stream) => {
    const peer = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:global.stun.twilio.com:3478' }
      ]
    });

    // Add local tracks to peer
    if (stream) {
      stream.getTracks().forEach(track => {
        peer.addTrack(track, stream);
      });
    }

    peer.onicecandidate = (event) => {
      if (event.candidate) {
        socket.emit('webrtc-ice-candidate', {
          targetUserId,
          candidate: event.candidate
        });
      }
    };

    peer.ontrack = (event) => {
      const remoteStream = event.streams[0];
      // Create audio element for remote stream if it doesn't exist
      if (!remoteAudioRefs.current[targetUserId]) {
        const audio = new Audio();
        audio.autoplay = true;
        remoteAudioRefs.current[targetUserId] = audio;
      }
      remoteAudioRefs.current[targetUserId].srcObject = remoteStream;
    };

    if (isInitiator) {
      peer.createOffer().then(offer => {
        return peer.setLocalDescription(offer);
      }).then(() => {
        socket.emit('webrtc-offer', {
          targetUserId,
          offer: peer.localDescription,
          roomId
        });
      });
    }

    return peer;
  };

  const joinCall = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      localStreamRef.current = stream;
      setIsInCall(true);
      socket.emit('join-voice', { roomId });
      toast.success("Joined Voice Channel");
    } catch (err) {
      toast.error("Microphone permission denied");
    }
  };

  const leaveCall = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(track => track.stop());
      localStreamRef.current = null;
    }
    
    Object.values(peersRef.current).forEach(peer => peer.close());
    peersRef.current = {};
    
    Object.values(remoteAudioRefs.current).forEach(audio => {
      audio.srcObject = null;
    });
    remoteAudioRefs.current = {};
    
    setIsInCall(false);
    setIsScreenSharing(false);
    setIsMuted(false);
    setActivePeers([]);
    socket.emit('leave-voice', { roomId });
    toast.info("Left Voice Channel");
  };

  const toggleMute = () => {
    if (localStreamRef.current) {
      const audioTrack = localStreamRef.current.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        setIsMuted(!audioTrack.enabled);
      }
    }
  };

  const toggleScreenShare = async () => {
    if (!isInCall) {
      toast.error("Join the voice call first to share screen");
      return;
    }

    try {
      if (isScreenSharing) {
        // Revert to mic only
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        replaceStream(stream);
        setIsScreenSharing(false);
      } else {
        // Get screen and mic
        const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        
        // Combine streams (Video from screen, Audio from mic)
        const combinedStream = new MediaStream([
          ...displayStream.getVideoTracks(),
          ...audioStream.getAudioTracks()
        ]);

        // When user clicks "Stop Sharing" on browser banner
        displayStream.getVideoTracks()[0].onended = () => {
          toggleScreenShare(); // revert
        };

        replaceStream(combinedStream);
        setIsScreenSharing(true);
      }
    } catch (err) {
      toast.error("Screen share failed or cancelled");
    }
  };

  const replaceStream = (newStream) => {
    localStreamRef.current.getTracks().forEach(track => track.stop());
    localStreamRef.current = newStream;
    
    Object.values(peersRef.current).forEach(peer => {
      const senders = peer.getSenders();
      newStream.getTracks().forEach(track => {
        const sender = senders.find(s => s.track && s.track.kind === track.kind);
        if (sender) {
          sender.replaceTrack(track);
        } else {
          peer.addTrack(track, newStream);
        }
      });
    });
  };

  return {
    isInCall,
    isScreenSharing,
    isMuted,
    activePeers,
    remoteAudioRefs, // can be used to attach to video tags if needed
    joinCall,
    leaveCall,
    toggleScreenShare,
    toggleMute
  };
};

export default useWebRTC;
