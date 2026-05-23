import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = express.Router();

// We will initialize Gemini per request if a custom key is provided
// Or fallback to env variable

const chatSchema = z.object({
  messages: z.array(z.object({
    role: z.enum(['user', 'model']),
    content: z.string(),
    images: z.array(z.object({
      inlineData: z.object({
        data: z.string(),
        mimeType: z.string()
      })
    })).optional()
  })),
  workspaceContext: z.any().optional(),
  apiKey: z.string().optional()
});

router.post('/chat', validate(chatSchema), async (req, res, next) => {
  const { messages, workspaceContext, apiKey } = req.body;

  const keyToUse = apiKey || process.env.GEMINI_API_KEY;
  if (!keyToUse) {
    return res.status(400).json({ error: 'Missing Gemini API Key. Please configure it in Settings.' });
  }

  const ai = new GoogleGenAI({ apiKey: keyToUse });

  try {
    const activeFile = workspaceContext?.files?.find(f => f.id === workspaceContext?.activeFileId);
    const fileList = workspaceContext?.files?.filter(f => f.type !== 'folder') || [];

    const sysPrompt = `You are Code-Pilot AI, an expert coding assistant inside a collaborative web IDE.

RULES:
1. When the user asks you to write or modify code, you MUST output the COMPLETE file content (not partial/snippets).
2. Every code block MUST have a filename comment on the VERY FIRST LINE inside the block. Use the format: // filename.ext (for JS/Java/etc) or <!-- filename.ext --> (for HTML) or /* filename.css */ (for CSS).
3. The filename MUST exactly match a file that exists in the workspace.
4. Your code blocks are AUTOMATICALLY applied to the user's files. Do NOT tell them to copy, paste, or click Apply.
5. Be concise in explanations. Code speaks louder than words.

WORKSPACE (${fileList.length} files):
${fileList.map(f => `--- ${f.name} ---\n${f.content || '(empty)'}\n---`).join('\n\n')}

ACTIVE FILE: ${activeFile ? activeFile.name : 'None'}

EXAMPLE of correct output format:
\`\`\`html
<!-- index.html -->
<!DOCTYPE html>
<html><head><title>Hello</title></head><body><h1>Hello World</h1></body></html>
\`\`\`
\`\`\`css
/* style.css */
h1 { color: red; }
\`\`\`
`;


    // Convert OpenAI style messages to Google AI style
    const contents = [];
    contents.push({ role: 'user', parts: [{ text: sysPrompt }] });
    contents.push({ role: 'model', parts: [{ text: "Understood. I have the context and will help accordingly." }] });

    for (const msg of messages) {
      const parts = [{ text: msg.content }];
      if (msg.images && msg.images.length > 0) {
        for (const img of msg.images) {
          parts.push({ inlineData: img.inlineData });
        }
      }
      contents.push({
        role: msg.role === 'user' ? 'user' : 'model',
        parts: parts
      });
    }

    // We use generateContentStream to support streaming responses eventually, 
    // but for now we'll just await the full response to keep it simple, or we can stream it via Server-Sent Events (SSE).
    // Let's use standard generateContent for simple HTTP response.
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: contents
    });

    res.status(200).json({ text: response.text });
  } catch (error) {
    next(error);
  }
});

export default router;
