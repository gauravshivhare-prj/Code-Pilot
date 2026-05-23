import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import logger from '../utils/logger.js';

export const requireAuth = async (req, res, next) => {
  const { authorization } = req.headers;

  if (!authorization) {
    return res.status(401).json({ error: 'Authorization token required' });
  }

  const token = authorization.split(' ')[1];

  try {
    const secret = process.env.JWT_ACCESS_SECRET || 'code_pilot_secret_key_dev';
    const { _id } = jwt.verify(token, secret);
    req.user = await User.findOne({ _id }).select('_id username color');
    next();
  } catch (error) {
    logger.warn(`Auth failed: ${error.message}`);
    res.status(401).json({ error: 'Request is not authorized' });
  }
};
