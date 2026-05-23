import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import Workspace from '../models/Workspace.js';

const router = express.Router();

// Get all workspaces for the logged-in user
router.get('/', requireAuth, async (req, res) => {
  try {
    const workspaces = await Workspace.find({
      $or: [
        { owner: req.user._id },
        { 'collaborators.user': req.user._id }
      ]
    }).populate('owner', 'username color');
    
    res.status(200).json(workspaces);
  } catch (error) {
    next(error);
  }
});

const createWorkspaceSchema = z.object({
  name: z.string().optional()
});

// Create a new workspace
router.post('/', requireAuth, validate(createWorkspaceSchema), async (req, res, next) => {
  const { name } = req.body;
  try {
    const workspace = new Workspace({
      name: name || 'Untitled Workspace',
      owner: req.user._id
    });
    await workspace.save();
    res.status(201).json(workspace);
  } catch (error) {
    next(error);
  }
});

// Get a specific workspace
router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const workspace = await Workspace.findById(req.params.id)
      .populate('owner', 'username color')
      .populate('collaborators.user', 'username color');
      
    if (!workspace) {
      return res.status(404).json({ error: 'Workspace not found' });
    }
    
    // Check access
    const isOwner = workspace.owner._id.equals(req.user._id);
    const isCollaborator = workspace.collaborators.some(c => c.user._id.equals(req.user._id));
    
    if (!workspace.isPublic && !isOwner && !isCollaborator) {
      return res.status(403).json({ error: 'Access denied' });
    }
    
    res.status(200).json(workspace);
  } catch (error) {
    next(error);
  }
});

// Get workspace by room ID (used by the editor connection)
router.get('/room/:roomId', requireAuth, async (req, res, next) => {
  try {
    let workspace = await Workspace.findOne({ roomId: req.params.roomId });
    
    // If it doesn't exist, we auto-create it for the user
    if (!workspace) {
      workspace = new Workspace({
        roomId: req.params.roomId,
        owner: req.user._id,
        files: []
      });
      await workspace.save();
    }
    
    res.status(200).json(workspace);
  } catch (error) {
    next(error);
  }
});

// Update workspace files by room ID
router.put('/room/:roomId/files', requireAuth, async (req, res, next) => {
  try {
    const { files } = req.body;
    const workspace = await Workspace.findOneAndUpdate(
      { roomId: req.params.roomId },
      { $set: { files } },
      { new: true }
    );
    
    if (!workspace) {
      return res.status(404).json({ error: 'Workspace not found' });
    }
    
    res.status(200).json({ success: true });
  } catch (error) {
    next(error);
  }
});

// Kick a user from the workspace
router.post('/room/:roomId/kick', requireAuth, async (req, res, next) => {
  try {
    const { targetUserId } = req.body;
    
    // Find the workspace to ensure the current user is the owner
    const workspace = await Workspace.findOne({ roomId: req.params.roomId });
    
    if (!workspace) {
      return res.status(404).json({ error: 'Workspace not found' });
    }
    
    if (workspace.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Only the workspace owner can kick users' });
    }
    
    // Add to banned list if not already there
    if (!workspace.bannedUsers.includes(targetUserId)) {
      workspace.bannedUsers.push(targetUserId);
      await workspace.save();
    }
    
    // Force disconnect the user's WebSocket
    if (req.app.locals.wss) {
      req.app.locals.wss.clients.forEach(client => {
        if (client.userId === targetUserId && client.roomName === `workspace-${req.params.roomId}`) {
          client.close(4000, 'Kicked by host');
        }
      });
    }
    
    res.status(200).json({ success: true, message: 'User kicked successfully' });
  } catch (error) {
    next(error);
  }
});

export default router;
