import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import rateLimit from 'express-rate-limit';

const router = express.Router();

// AI Usage Limiter (e.g. 50 requests per 3 hours)
const aiLimiter = rateLimit({
  windowMs: 3 * 60 * 60 * 1000, // 3 hours
  max: 50, // Limit each IP to 50 requests per windowMs
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      error: "AI is resting! 😴 You've reached your usage limit for the past 3 hours. Please take a 30-minute break and try again later."
    });
  }
});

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
  apiKey: z.string().optional(),
  modelName: z.string().optional()
});

router.post('/chat', aiLimiter, validate(chatSchema), async (req, res, next) => {
  const { messages, workspaceContext, apiKey, modelName } = req.body;
  const targetModel = modelName || 'gemini-2.5-flash';
  const isGemini = targetModel.startsWith('gemini');

  try {
    const activeFile = workspaceContext?.files?.find(f => f.id === workspaceContext?.activeFileId);
    const fileList = workspaceContext?.files?.filter(f => f.type !== 'folder') || [];

    const sysPrompt = `You are Code-Pilot AI, an expert coding assistant inside a collaborative web IDE.

RULES:
1. When the user asks you to write or modify code, you MUST output the COMPLETE file content (not partial/snippets).
2. Every code block MUST have a filename comment on the VERY FIRST LINE inside the block. Use the format: // filename.ext (for JS/Java/etc) or <!-- filename.ext --> (for HTML) or /* filename.css */ (for CSS).
3. If the user asks you to create a new file inside a folder, you have FULL AUTHORITY to do so! Simply specify the relative path in the comment (e.g. <!-- webpage/index.html -->). The IDE will automatically create the folders and files for you!
4. Your code blocks are AUTOMATICALLY applied to the user's files. Do NOT tell them to copy, paste, or click Apply.
5. Be concise in explanations. Code speaks louder than words.

WORKSPACE (${fileList.length} files):
${fileList.map(f => `--- ${f.name} ---\n${f.content || '(empty)'}\n---`).join('\n\n')}

ACTIVE FILE: ${activeFile ? activeFile.name : 'None'}

EXAMPLE of correct output format:
\`\`\`html
<!-- webpage/index.html -->
<!DOCTYPE html>
<html><head><title>Hello</title></head><body><h1>Hello World</h1></body></html>
\`\`\`
\`\`\`css
/* webpage/style.css */
h1 { color: red; }
\`\`\`
`;

    let aiText = '';

    if (isGemini) {
      // Use Google Gemini SDK directly
      const keyToUse = apiKey || process.env.GEMINI_API_KEY;
      if (!keyToUse) {
        return res.status(400).json({ error: 'Missing Gemini API Key. Please configure it in .env or Settings.' });
      }

      const ai = new GoogleGenAI({ apiKey: keyToUse });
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

      const response = await ai.models.generateContent({
        model: targetModel,
        contents: contents
      });
      aiText = response.text;

    } else {
      // Use OpenRouter for Claude/GPT
      const keyToUse = apiKey || process.env.OPENROUTER_API_KEY;
      if (!keyToUse) {
        return res.status(400).json({ error: 'Missing OpenRouter API Key for this model. Please add it to .env.' });
      }

      const openRouterMessages = [];
      openRouterMessages.push({ role: 'system', content: sysPrompt });

      for (const msg of messages) {
        if (msg.images && msg.images.length > 0) {
          const contentArr = [{ type: 'text', text: msg.content }];
          for (const img of msg.images) {
            contentArr.push({
              type: 'image_url',
              image_url: { url: `data:${img.inlineData.mimeType};base64,${img.inlineData.data}` }
            });
          }
          openRouterMessages.push({
            role: msg.role === 'user' ? 'user' : 'assistant',
            content: contentArr
          });
        } else {
          openRouterMessages.push({
            role: msg.role === 'user' ? 'user' : 'assistant',
            content: msg.content
          });
        }
      }

      const modelMap = {
        'claude-3-5-sonnet': 'anthropic/claude-3.5-sonnet',
        'claude-3-opus': 'anthropic/claude-3-opus',
        'gpt-4o': 'openai/gpt-4o'
      };
      
      const openRouterModel = modelMap[targetModel] || targetModel;

      const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${keyToUse}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "http://localhost:3000",
          "X-Title": "Code-Pilot IDE"
        },
        body: JSON.stringify({
          model: openRouterModel,
          messages: openRouterMessages
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        console.error("OpenRouter Error Data:", JSON.stringify(errorData));
        throw new Error(errorData.error?.message || 'OpenRouter API request failed');
      }

      const data = await response.json();
      aiText = data.choices[0]?.message?.content || "";
    }

    res.status(200).json({ text: aiText });
  } catch (error) {
    console.error("AI Route Error:", error.message);
    res.status(400).json({ error: error.message });
  }
});

export default router;
