import 'dotenv/config';
import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import dotenv from 'dotenv';
import { WebSocketServer } from 'ws';
import { setupWSConnection } from 'y-websocket/bin/utils';
import mongoose from 'mongoose';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import authRoutes from './routes/auth.js';
import aiRoutes from './routes/ai.js';
import executeRoutes from './routes/execute.js';
import userRoutes from './routes/user.js';
import workspaceRoutes from './routes/workspace.js';
import logger from './utils/logger.js';

dotenv.config();

if (!process.env.JWT_ACCESS_SECRET && process.env.NODE_ENV === 'production') {
  logger.error('FATAL: JWT_ACCESS_SECRET environment variable is missing.');
  process.exit(1);
}

const app = express();

app.use(cookieParser());
// Security Middleware
app.use(helmet());

// Rate Limiting
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/', apiLimiter);

app.use(cors({
  origin: process.env.NODE_ENV === 'production' ? 'https://code-pilot.app' : ['http://localhost:5173', 'http://localhost:5174'],
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  credentials: true
}));
app.use(express.json({ limit: '1mb' })); // Allow larger code files for execution

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/execute', executeRoutes);
app.use('/api/user', userRoutes);
app.use('/api/workspaces', workspaceRoutes);

// MongoDB Connection
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/codepilot';
mongoose.connect(MONGO_URI)
  .then(() => logger.info('Connected to MongoDB'))
  .catch((err) => logger.error('MongoDB connection error:', err));

// Global Error Handler
app.use((err, req, res, next) => {
  logger.error(`[Global Error] ${err.message}`, { stack: err.stack });
  res.status(500).json({ error: 'Internal Server Error' });
});

const server = http.createServer(app);

// Socket.IO for general communication (chat, signaling, terminal)
const io = new Server(server, {
  cors: {
    origin: '*', 
    methods: ['GET', 'POST'],
  },
});

io.on('connection', (socket) => {
  console.log(`Socket.IO User connected: ${socket.id}`);

  socket.on('disconnect', () => {
    console.log(`Socket.IO User disconnected: ${socket.id}`);
  });
});

// Yjs WebSocket server for CRDT collaboration
const wss = new WebSocketServer({ noServer: true });
app.locals.wss = wss;

server.on('upgrade', async (request, socket, head) => {
  // We can parse the URL to get the token or room name
  const url = new URL(request.url, `http://${request.headers.host}`);
  const token = url.searchParams.get('token');
  
  if (!token) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    socket.destroy();
    return;
  }

  try {
    const secret = process.env.JWT_ACCESS_SECRET || 'code_pilot_secret_key_dev';
    const decodedToken = jwt.verify(token, secret);
    
    // Parse room name from URL path
    const roomPath = request.url.split('?')[0].slice(1); // e.g. workspace-123
    const roomId = roomPath.replace('workspace-', '');
    
    // Import Workspace model here to avoid circular dep if needed, but we can just use mongoose.model
    const Workspace = mongoose.model('Workspace');
    const workspace = await Workspace.findOne({ roomId });
    
    if (workspace && workspace.bannedUsers.includes(decodedToken._id)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      ws.userId = decodedToken._id;
      ws.roomName = roomPath;
      wss.emit('connection', ws, request);
    });
  } catch (err) {
    logger.error('WebSocket auth failed:', { message: err.message, name: err.name, tokenPreview: token?.substring(0, 10) });
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    socket.destroy();
  }
});

wss.on('connection', (conn, req) => {
  setupWSConnection(conn, req);
});

const PORT = process.env.PORT || 5000;

app.get('/', (req, res) => {
  res.send('Code-Pilot Server is running');
});

server.listen(PORT, () => {
  logger.info(`Server is running on port ${PORT}`);
});
