import express from 'express';
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { exec } from 'child_process';
import util from 'util';
import os from 'os';
import logger from '../utils/logger.js';

const execPromise = util.promisify(exec);

const router = express.Router();

const LANGUAGE_MAP = {
  javascript: { ext: 'js' },
  python: { ext: 'py' },
  cpp: { ext: 'cpp' },
  java: { ext: 'java' }
};

const executeSchema = z.object({
  language: z.string(),
  code: z.string().min(1)
});

router.post('/run', requireAuth, validate(executeSchema), async (req, res, next) => {
  const { language, code } = req.body;

  const langConfig = LANGUAGE_MAP[language.toLowerCase()];
  if (!langConfig) {
    return res.status(400).json({ error: `Language ${language} is not supported yet` });
  }

  const tempId = crypto.randomBytes(8).toString('hex');
  const tempFileName = `temp_${tempId}.${langConfig.ext}`;
  // Use OS temp dir to avoid triggering nodemon restarts
  const hostDir = path.join(os.tmpdir(), 'code_pilot_executions');
  const tempFilePath = path.join(hostDir, tempFileName);

  try {
    await fs.mkdir(hostDir, { recursive: true });
    await fs.writeFile(tempFilePath, code);

    // Build the native command based on language
    let nativeCmd = '';
    const langLower = language.toLowerCase();

    if (langLower === 'javascript') {
      nativeCmd = `node "${tempFilePath}"`;
    } else if (langLower === 'python') {
      nativeCmd = `python "${tempFilePath}"`;
    } else if (langLower === 'cpp') {
      const outPath = path.join(hostDir, `temp_${tempId}.exe`);
      nativeCmd = `g++ "${tempFilePath}" -o "${outPath}" && "${outPath}"`;
    } else if (langLower === 'java') {
      nativeCmd = `java "${tempFilePath}"`;
    }

    logger.info(`Executing: ${nativeCmd}`);

    const { stdout, stderr } = await execPromise(nativeCmd, { timeout: 15000 });
    return res.status(200).json({ output: stdout, error: stderr });

  } catch (execErr) {
    // exec errors have stdout/stderr attached
    if (execErr.stdout !== undefined || execErr.stderr !== undefined) {
      return res.status(400).json({
        output: execErr.stdout || '',
        error: execErr.stderr || execErr.message
      });
    }
    next(execErr);
  } finally {
    // Cleanup temp file
    await fs.unlink(tempFilePath).catch(() => {});
    // Cleanup cpp executable if exists
    const exePath = path.join(hostDir, `temp_${tempId}.exe`);
    await fs.unlink(exePath).catch(() => {});
  }
});

export default router;
