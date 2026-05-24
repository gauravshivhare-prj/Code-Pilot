import pty from 'node-pty';
import os from 'os';
import path from 'path';
import fs from 'fs/promises';
import mongoose from 'mongoose';
import Docker from 'dockerode';

const shell = os.platform() === 'win32' ? 'powershell.exe' : 'bash';
const docker = new Docker(); // Tries to connect to local Docker socket

export const setupTerminal = (io) => {
  const terminalNamespace = io.of('/terminal');

  terminalNamespace.on('connection', async (socket) => {
    console.log(`Terminal connected: ${socket.id}`);
    const roomId = socket.handshake.query?.roomId;
    
    let cwd = process.cwd();
    let workspaceDir = null;

    if (roomId) {
      try {
        const Workspace = mongoose.model('Workspace');
        const workspace = await Workspace.findOne({ roomId });
        
        if (workspace && workspace.files) {
          workspaceDir = path.join(os.tmpdir(), 'codepilot_workspaces', roomId);
          await fs.mkdir(workspaceDir, { recursive: true });

          const getFilePath = (nodeId, filesMap) => {
            const node = filesMap[nodeId];
            if (!node) return null;
            if (node.parentId === 'root' || !node.parentId) {
              return node.name;
            }
            const parentPath = getFilePath(node.parentId, filesMap);
            return parentPath ? path.join(parentPath, node.name) : node.name;
          };

          const filesMap = {};
          workspace.files.forEach(f => filesMap[f.id] = f);

          for (const file of workspace.files) {
            const fullPath = getFilePath(file.id, filesMap);
            if (fullPath) {
              const absolutePath = path.join(workspaceDir, fullPath);
              if (file.type === 'folder') {
                await fs.mkdir(absolutePath, { recursive: true }).catch(() => {});
              } else {
                const dir = path.dirname(absolutePath);
                await fs.mkdir(dir, { recursive: true }).catch(() => {});
                await fs.writeFile(absolutePath, file.content || '');
              }
            }
          }
          cwd = workspaceDir;
          console.log(`[Terminal] Initialized workspace dir at: ${cwd}`);
        }
      } catch (err) {
        console.error('[Terminal] Error setting up workspace directory:', err);
      }
    }

    // Check if Docker is available
    let isDockerAvailable = false;
    try {
      await docker.ping();
      isDockerAvailable = true;
    } catch (err) {
      console.log('[Terminal] Docker not available, falling back to node-pty host terminal.');
    }

    if (isDockerAvailable) {
      try {
        socket.emit('output', '\x1b[33m[System] Initializing secure Docker container...\x1b[0m\r\n');
        
        // Ensure image exists
        const imageName = 'node:20-alpine';
        try {
          await docker.getImage(imageName).inspect();
        } catch (e) {
          socket.emit('output', `\x1b[33m[System] Pulling ${imageName} image (this may take a minute)...\x1b[0m\r\n`);
          await new Promise((resolve, reject) => {
            docker.pull(imageName, (err, stream) => {
              if (err) return reject(err);
              docker.modem.followProgress(stream, onFinished, onProgress);
              function onFinished(err, output) { if (err) reject(err); else resolve(output); }
              function onProgress(event) { /* suppress verbose pull logs */ }
            });
          });
        }

        const containerOptions = {
          Image: imageName,
          Cmd: ['/bin/sh'],
          Tty: true,
          OpenStdin: true,
          StdinOnce: false,
          WorkingDir: '/workspace',
        };

        if (workspaceDir) {
          containerOptions.HostConfig = {
            Binds: [`${workspaceDir}:/workspace`]
          };
        }

        const container = await docker.createContainer(containerOptions);
        await container.start();

        const stream = await container.attach({ stream: true, stdin: true, stdout: true, stderr: true });

        socket.emit('output', '\x1b[32m[System] Attached to isolated container.\x1b[0m\r\n');
        stream.write('ls -la\r');

        stream.on('data', (chunk) => {
          socket.emit('output', chunk.toString('utf8'));
        });

        socket.on('input', (data) => {
          stream.write(data);
        });

        socket.on('resize', ({ cols, rows }) => {
          container.resize({ h: rows, w: cols }).catch(() => {});
        });

        socket.on('disconnect', async () => {
          console.log(`[Terminal] Disconnected: destroying container ${container.id.substring(0,8)}`);
          try {
            await container.stop({ t: 2 });
            await container.remove({ force: true });
          } catch (e) {
            console.error('Error cleaning up container:', e.message);
          }
        });

        return; // Successfully initialized Docker terminal
      } catch (dockerErr) {
        console.error('[Terminal] Docker setup failed, falling back to node-pty:', dockerErr.message);
        socket.emit('output', `\x1b[31m[System] Docker error: ${dockerErr.message}\r\nFalling back to host terminal...\x1b[0m\r\n`);
      }
    }

    // FALLBACK: node-pty on host OS
    const ptyProcess = pty.spawn(shell, [], {
      name: 'xterm-color',
      cols: 80,
      rows: 24,
      cwd: cwd,
      env: process.env
    });

    socket.emit('output', '\x1b[33m[WARNING] Docker is not running. Using unsafe host-mode terminal.\x1b[0m\r\n');
    
    if (cwd !== process.cwd()) {
      if (os.platform() !== 'win32') {
        ptyProcess.write(`ls -la\r`);
      } else {
        ptyProcess.write(`dir\r`);
      }
    }

    ptyProcess.onData((data) => {
      socket.emit('output', data);
    });

    socket.on('input', (data) => {
      ptyProcess.write(data);
    });

    socket.on('resize', ({ cols, rows }) => {
      try {
        ptyProcess.resize(cols, rows);
      } catch (err) {}
    });

    socket.on('disconnect', () => {
      console.log(`[Terminal] Disconnected fallback: ${socket.id}`);
      ptyProcess.kill();
    });
  });
};
