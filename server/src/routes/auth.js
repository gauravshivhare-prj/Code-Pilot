import express from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import User from '../models/User.js';
import { validate } from '../middleware/validate.js';

const router = express.Router();

const generateTokens = (user) => {
  const accessToken = jwt.sign(
    { _id: user._id }, 
    process.env.JWT_ACCESS_SECRET || 'code_pilot_secret_key_dev', 
    { expiresIn: '24h' }
  );
  
  const refreshToken = jwt.sign(
    { _id: user._id }, 
    process.env.JWT_REFRESH_SECRET || 'code_pilot_refresh_secret_key_dev', 
    { expiresIn: '7d' }
  );

  return { accessToken, refreshToken };
};

const authSchema = z.object({
  username: z.string().min(3, 'Username must be at least 3 characters'),
  email: z.string().email('Invalid email address').optional(), // optional for login
  password: z.string().min(6, 'Password must be at least 6 characters')
});

// Signup route
router.post('/signup', validate(authSchema), async (req, res, next) => {
  const { username, email, password } = req.body;

  if (!email) {
    return res.status(400).json({ error: 'Email is required for signup' });
  }

  try {
    const existingUser = await User.findOne({ $or: [{ username }, { email }] });
    if (existingUser) {
      return res.status(400).json({ error: 'Username or email already taken' });
    }

    const user = new User({ username, email, password });
    await user.save();

    const { accessToken, refreshToken } = generateTokens(user);
    
    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
    });

    res.status(201).json({ _id: user._id, username: user.username, email: user.email, profilePic: user.profilePic, token: accessToken, color: user.color });
  } catch (error) {
    next(error);
  }
});

// Login route
router.post('/login', validate(authSchema), async (req, res, next) => {
  const { username, password } = req.body;

  try {
    const user = await User.findOne({ username });
    if (!user) {
      return res.status(400).json({ error: 'Incorrect username' });
    }

    const match = await user.comparePassword(password);
    if (!match) {
      return res.status(400).json({ error: 'Incorrect password' });
    }

    const { accessToken, refreshToken } = generateTokens(user);

    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
    });

    res.status(200).json({ _id: user._id, username: user.username, email: user.email, profilePic: user.profilePic, token: accessToken, color: user.color });
  } catch (error) {
    next(error);
  }
});

// Refresh Token route
router.post('/refresh', async (req, res, next) => {
  const { refreshToken } = req.cookies;

  if (!refreshToken) {
    return res.status(401).json({ error: 'No refresh token provided' });
  }

  try {
    const payload = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET || 'code_pilot_refresh_secret_key_dev');
    const user = await User.findById(payload._id);
    
    if (!user) {
      return res.status(401).json({ error: 'Invalid user' });
    }

    const { accessToken, refreshToken: newRefreshToken } = generateTokens(user);

    res.cookie('refreshToken', newRefreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000
    });

    res.status(200).json({ _id: user._id, username: user.username, email: user.email, profilePic: user.profilePic, token: accessToken, color: user.color });
  } catch (error) {
    res.clearCookie('refreshToken');
    res.status(401).json({ error: 'Invalid or expired refresh token' });
  }
});

// Logout route
router.post('/logout', (req, res) => {
  res.clearCookie('refreshToken');
  res.status(200).json({ message: 'Logged out successfully' });
});

export default router;
