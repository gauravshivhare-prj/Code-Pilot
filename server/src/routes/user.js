import express from 'express';
import multer from 'multer';
import ImageKit from 'imagekit';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage() });

const imagekit = new ImageKit({
  publicKey: process.env.IMAGEKIT_PUBLIC_KEY,
  privateKey: process.env.IMAGEKIT_PRIVATE_KEY,
  urlEndpoint: process.env.IMAGEKIT_URL_ENDPOINT
});

router.post('/profile-pic', requireAuth, upload.single('image'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image provided' });
    }

    const response = await imagekit.upload({
      file: req.file.buffer, 
      fileName: `profile_${req.user._id}_${Date.now()}.jpg`,
      folder: '/code_pilot_profiles'
    });

    const user = await User.findByIdAndUpdate(
      req.user._id,
      { profilePic: response.url },
      { new: true }
    );

    res.status(200).json({ profilePic: user.profilePic });
  } catch (error) {
    next(error);
  }
});

export default router;
