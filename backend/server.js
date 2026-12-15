const path = require('path');
// Load backend/.env explicitly so the same file is used regardless of the
// working directory the server is started from. On Vercel the values come
// from the dashboard env vars instead and dotenv simply finds no file.
require('dotenv').config({ path: path.join(__dirname, '.env') });
const express = require('express');
const app = express();
const cors = require('cors');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');

// Secrets come only from the environment (backend/.env locally, Vercel
// dashboard in production). There are deliberately no hardcoded fallbacks:
// a missing secret is a deploy/config error and must fail fast at startup
// rather than silently signing tokens / connecting with a public value.
const MONGO_URI = process.env.MONGO_URI;
const JWT_SECRET = process.env.JWT_SECRET;
const IMGBB_API_KEY = process.env.IMGBB_API_KEY;
// Do not throw at import time: on Vercel that crashes the whole function
// with an opaque FUNCTION_INVOCATION_FAILED. Instead, record the problem
// and let the /api middleware below return a readable 503 JSON response.
let configError = null;
if (!MONGO_URI) {
  configError = 'MONGO_URI is not set';
} else if (!JWT_SECRET) {
  configError = 'JWT_SECRET is not set';
}
if (configError) {
  console.error(`Configuration error: ${configError}. Copy backend/.env.example to backend/.env locally, or set it in the Vercel dashboard.`);
}

// CORS configuration (same-origin Vercel traffic does not need CORS;
// FRONTEND_URL lets a separately-hosted frontend call this API)
const allowedOrigins = ['http://localhost:3000', 'http://localhost:3001', 'http://localhost:5000'];
if (process.env.FRONTEND_URL) allowedOrigins.push(process.env.FRONTEND_URL);
app.use(cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Origin', 'Accept']
}));

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true }));

// Request logger middleware (passwords redacted so credentials never reach logs)
app.use((req, res, next) => {
  const safeBody = { ...(req.body || {}) };
  if (safeBody.password) safeBody.password = '[REDACTED]';
  console.log(`${req.method} ${req.path}`, safeBody);
  next();
});

// Static files + SPA fallback are only needed for the local Express server.
// On Vercel, the static build is served by the platform and only /api/*
// requests reach this app (see api/index.js), so skip file serving there.
if (!process.env.VERCEL) {
  // Serve static files from the React app's public directory
  app.use(express.static(path.join(__dirname, '../public'), {
    index: false,
    dotfiles: 'ignore'
  }));

  // Handle manifest.json specifically
  app.get('/manifest.json', (req, res) => {
      res.sendFile(path.join(__dirname, '../public/manifest.json'));
  });

  app.get('/%PUBLIC_URL%/manifest.json', (req, res) => {
      res.sendFile(path.join(__dirname, '../public/manifest.json'));
  });

  app.get('/favicon.ico', (req, res) => {
      res.sendFile(path.join(__dirname, '../public/favicon.ico'));
  });

  // Basic route for testing
  app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, '../public/index.html'));
  });
}

// MongoDB Connection (MONGO_URI is loaded and validated at the top)

// Cached connection so the same app works as a long-lived local server
// and as a reused Vercel serverless function (api/index.js).
let cached = global.__renewwasteMongoose;
if (!cached) {
  cached = global.__renewwasteMongoose = { conn: null, promise: null };
}

async function connectDB() {
  if (cached.conn) return cached.conn;
  if (!cached.promise) {
    cached.promise = mongoose.connect(MONGO_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true
    })
      .then(m => {
        console.log('✅ MongoDB Connected Successfully!');
        cached.conn = m;
        return m;
      })
      .catch(err => {
        cached.promise = null; // allow the next request to retry
        throw err;
      });
  }
  return cached.promise;
}

// Kick off the connection at startup. Failures are logged (not fatal) and
// retried on the next API request by the middleware below.
if (MONGO_URI) {
  connectDB().catch(err => {
    console.error('❌ MongoDB Connection Error:', err.message);
  });
}

// Ensure the DB is connected before handling API requests (serverless-safe).
app.use('/api', async (req, res, next) => {
  if (configError) {
    return res.status(503).json({ success: false, error: 'Server configuration incomplete', message: configError });
  }
  try {
    await connectDB();
    next();
  } catch (err) {
    console.error('❌ MongoDB Connection Error:', err.message);
    res.status(503).json({ success: false, error: 'Database unavailable', message: 'Database unavailable' });
  }
});

// JWT_SECRET is loaded and validated at the top of the file.

// ==================== MONGOOSE MODELS ====================

// User Schema
const userSchema = new mongoose.Schema({
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    createdAt: { type: Date, default: Date.now }
});
const User = mongoose.model('User', userSchema);

// Item Schema
const itemSchema = new mongoose.Schema({
    title: { type: String, required: true },
    description: { type: String },
    category: { type: String },
    price: { type: Number, default: 0 },
    imageUrl: { type: String, required: true },
    listingType: { type: String, default: 'sell' },
    wasteCategory: { type: String, required: true },
    quantity: { type: Number, required: true },
    userId: { type: String },
    createdAt: { type: Date, default: Date.now }
});
const Item = mongoose.model('Item', itemSchema);

// Order Schema
const orderSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    itemId: { type: mongoose.Schema.Types.ObjectId, ref: 'Item', required: true },
    // Snapshot of the item at order time, so the order history still shows
    // correctly even if the listing is later edited or removed.
    itemTitle: { type: String },
    itemPrice: { type: Number },
    itemImageUrl: { type: String },
    itemListingType: { type: String },
    deliveryAddress: { type: String, required: true },
    status: { type: String, default: 'placed' },
    orderDate: { type: Date, default: Date.now }
});
const Order = mongoose.model('Order', orderSchema);

// Feedback Schema (persisted via POST /api/feedback)
const feedbackSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    message: { type: String, required: true, trim: true },
    createdAt: { type: Date, default: Date.now }
});
const Feedback = mongoose.model('Feedback', feedbackSchema);

// ==================== AUTH MIDDLEWARE ====================
// Verifies the Bearer JWT sent by the frontend and attaches req.userId.
// Applied to write/sensitive routes; public reads (GET /api/items) stay open.
function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).json({ success: false, error: 'Authentication required', message: 'Authentication required' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.userId = decoded.userId;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, error: 'Invalid or expired token', message: 'Invalid or expired token' });
  }
}

// ==================== ITEMS API ====================

// POST - Create new item (login required)
app.post('/api/items', requireAuth, async (req, res) => {
  try {
    const { title, description, category, price, listingType, wasteCategory, quantity, imageUrl } = req.body;

    if (!title || !wasteCategory || !quantity || !imageUrl) {
      return res.status(400).json({ success: false, error: 'Missing required fields', message: 'Missing required fields' });
    }

    const parsedQuantity = Number(quantity);
    if (!Number.isFinite(parsedQuantity) || parsedQuantity <= 0) {
      return res.status(400).json({ success: false, error: 'Invalid quantity', message: 'Invalid quantity' });
    }

    let parsedPrice = 0;
    if (listingType === 'sell') {
      parsedPrice = Number(price);
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        return res.status(400).json({ success: false, error: 'Invalid price', message: 'Invalid price' });
      }
    }

    const newItem = new Item({
      title,
      description: description || '',
      category: category || '',
      price: parsedPrice,
      imageUrl,
      listingType: listingType || 'sell',
      wasteCategory,
      quantity: parsedQuantity,
      userId: req.userId
    });

    const savedItem = await newItem.save();
    res.status(201).json(savedItem);
  } catch (error) {
    console.error('Server error:', error);
    res.status(500).json({ success: false, error: 'Failed to create item', message: 'Failed to create item' });
  }
});

// GET - Fetch all items (public)
app.get('/api/items', async (req, res) => {
  try {
    const items = await Item.find().sort({ createdAt: -1 });
    res.setHeader('Content-Type', 'application/json');
    res.status(200).json(items);
  } catch (error) {
    console.error('Error fetching items:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch items', message: 'Failed to fetch items' });
  }
});

// ==================== IMAGE UPLOAD API ====================
// The browser never talks to imgBB directly (the API key would be public
// in the JS bundle). It POSTs the file here with its Bearer token; the
// server forwards it to imgBB using the secret IMGBB_API_KEY.

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 }
});

// multer errors (e.g. file too large) must become a 400, not the generic 500.
function singleImage(req, res, next) {
  upload.single('image')(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      return res.status(400).json({ success: false, error: err.message, message: err.message });
    }
    if (err) {
      return res.status(400).json({ success: false, error: 'Failed to process uploaded file', message: 'Failed to process uploaded file' });
    }
    return next();
  });
}

// POST - Upload an image (login required)
app.post('/api/upload', requireAuth, singleImage, async (req, res) => {
  if (!IMGBB_API_KEY) {
    return res.status(503).json({ success: false, error: 'Image upload is not configured', message: 'Image upload is not configured' });
  }

  if (!req.file) {
    return res.status(400).json({ success: false, error: 'No image file provided', message: 'No image file provided' });
  }

  try {
    const url = `https://api.imgbb.com/1/upload?key=${IMGBB_API_KEY}`;

    // imgBB accepts either a binary multipart field or a base64 string;
    // try binary first, then fall back to base64 for compatibility.
    const attempts = [
      () => {
        const form = new FormData();
        form.append('image', new Blob([req.file.buffer], { type: req.file.mimetype }), req.file.originalname || 'image');
        return fetch(url, { method: 'POST', body: form });
      },
      () => {
        const form = new FormData();
        form.append('image', req.file.buffer.toString('base64'));
        return fetch(url, { method: 'POST', body: form });
      }
    ];

    let data = null;
    for (const attempt of attempts) {
      const upstream = await attempt();
      data = await upstream.json().catch(() => null);
      if (upstream.ok && data?.data?.url) break;
      data = null;
    }

    if (!data?.data?.url) {
      return res.status(502).json({ success: false, error: 'Image host rejected the upload', message: 'Image host rejected the upload' });
    }

    return res.status(201).json({
      success: true,
      url: data.data.url,
      data: { url: data.data.url, display_url: data.data.display_url || data.data.url }
    });
  } catch (error) {
    console.error('Upload error:', error);
    return res.status(502).json({ success: false, error: 'Failed to upload image', message: 'Failed to upload image' });
  }
});

// GET - Fetch the logged-in user's own listings with order stats (login required)
// Shows every listing the user created (ordered or not) plus how many
// orders each received and who bought/claimed it.
app.get('/api/items/mine', requireAuth, async (req, res) => {
  try {
    const items = await Item.find({ userId: req.userId }).sort({ createdAt: -1 }).lean();
    if (!items.length) {
      return res.status(200).json([]);
    }

    const orders = await Order.find({ itemId: { $in: items.map(i => i._id) } })
      .populate('userId', 'email')
      .select('itemId userId')
      .lean();

    const statsByItem = new Map();
    for (const order of orders) {
      const key = String(order.itemId);
      if (!statsByItem.has(key)) statsByItem.set(key, { count: 0, buyers: [] });
      const stats = statsByItem.get(key);
      stats.count += 1;
      const email = order.userId?.email;
      if (email && !stats.buyers.includes(email)) stats.buyers.push(email);
    }

    const result = items.map(item => {
      const stats = statsByItem.get(String(item._id)) || { count: 0, buyers: [] };
      return { ...item, orderCount: stats.count, buyers: stats.buyers };
    });

    res.status(200).json(result);
  } catch (error) {
    console.error('Error fetching my listings:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch your listings', message: 'Failed to fetch your listings' });
  }
});

// ==================== AUTH API ====================

// POST - Signup
app.post('/api/auth/signup', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = req.body?.password;

    if (!email || !password || typeof password !== 'string') {
      return res.status(400).json({ success: false, error: 'Email and password are required', message: 'Email and password are required' });
    }
    if (!/.+@.+\..+/.test(email)) {
      return res.status(400).json({ success: false, error: 'Invalid email address', message: 'Invalid email address' });
    }
    if (password.length < 6) {
      return res.status(400).json({ success: false, error: 'Password must be at least 6 characters', message: 'Password must be at least 6 characters' });
    }

    // Check if user exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ message: 'User already exists' });
    }
    
    const hashedPassword = await bcrypt.hash(password, 12);
    
    const newUser = new User({
      email,
      password: hashedPassword
    });
    
    await newUser.save();
    
    const token = jwt.sign(
      { userId: newUser._id },
      JWT_SECRET,
      { expiresIn: '1h' }
    );

    res.status(201).json({ token, userId: newUser._id });
  } catch (error) {
    res.status(500).json({ message: 'Error creating user' });
  }
});

// POST - Login
app.post('/api/auth/login', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = req.body?.password;

    if (!email || !password || typeof password !== 'string') {
      return res.status(400).json({ success: false, error: 'Email and password are required', message: 'Email and password are required' });
    }

    const user = await User.findOne({ email });

    if (!user) {
      return res.status(401).json({ message: 'Authentication failed' });
    }

    const isValidPassword = await bcrypt.compare(password, user.password);

    if (!isValidPassword) {
      return res.status(401).json({ message: 'Authentication failed' });
    }

    const token = jwt.sign(
      { userId: user._id },
      JWT_SECRET,
      { expiresIn: '1h' }
    );

    res.json({ token, userId: user._id });
  } catch (error) {
    res.status(500).json({ message: 'Error logging in' });
  }
});

// ==================== ORDERS API ====================

// POST - Create order (login required; order is linked to the token user)
app.post('/api/orders', requireAuth, async (req, res) => {
  try {
    const { deliveryAddress, itemId } = req.body || {};

    if (!deliveryAddress || !String(deliveryAddress).trim()) {
      return res.status(400).json({
        success: false,
        error: 'Please provide your complete delivery address',
        message: 'Please provide your complete delivery address'
      });
    }

    if (!itemId || !mongoose.Types.ObjectId.isValid(itemId)) {
      return res.status(400).json({ success: false, error: 'Invalid item', message: 'Invalid item' });
    }

    const item = await Item.findById(itemId);
    if (!item) {
      return res.status(404).json({ success: false, error: 'Item not found', message: 'Item not found' });
    }

    // The seller cannot buy/claim/exchange their own listing.
    if (item.userId && String(item.userId) === String(req.userId)) {
      return res.status(400).json({ success: false, error: 'You cannot order your own item', message: 'You cannot order your own item' });
    }

    // Atomically reserve one unit so concurrent orders cannot oversell.
    const reserved = await Item.findOneAndUpdate(
      { _id: itemId, quantity: { $gte: 1 } },
      { $inc: { quantity: -1 } },
      { new: true }
    );

    if (!reserved) {
      return res.status(400).json({ success: false, error: 'Item is out of stock', message: 'Item is out of stock' });
    }

    try {
      const savedOrder = await new Order({
        userId: req.userId,
        itemId,
        itemTitle: reserved.title,
        itemPrice: reserved.price,
        itemImageUrl: reserved.imageUrl,
        itemListingType: reserved.listingType,
        deliveryAddress: String(deliveryAddress).trim(),
        status: 'placed'
      }).save();

      return res.status(201).json({
        success: true,
        message: 'Thank you! Your order has been placed successfully.',
        order: savedOrder
      });
    } catch (saveError) {
      // Roll back the reservation so stock stays consistent.
      await Item.updateOne({ _id: itemId }, { $inc: { quantity: 1 } });
      throw saveError;
    }
  } catch (error) {
    console.error('Order error:', error);
    res.status(500).json({
      success: false,
      error: 'Sorry, we could not place your order. Please try again.',
      message: 'Sorry, we could not place your order. Please try again.'
    });
  }
});

// GET - Fetch the logged-in user's orders with item details (login required)
app.get('/api/orders', requireAuth, async (req, res) => {
  try {
    const orders = await Order.find({ userId: req.userId })
      .populate('itemId', 'title price imageUrl wasteCategory listingType')
      .sort({ orderDate: -1 });
    res.status(200).json(orders);
  } catch (error) {
    console.error('Error fetching orders:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch orders', message: 'Failed to fetch orders' });
  }
});

// GET - Fetch orders placed ON the logged-in user's listings (seller view)
app.get('/api/orders/received', requireAuth, async (req, res) => {
  try {
    const myItems = await Item.find({ userId: req.userId }).select('_id');
    const itemIds = myItems.map(item => item._id);

    const orders = itemIds.length
      ? await Order.find({ itemId: { $in: itemIds } })
          .populate('itemId', 'title price imageUrl wasteCategory listingType')
          .populate('userId', 'email')
          .sort({ orderDate: -1 })
      : [];

    res.status(200).json(orders);
  } catch (error) {
    console.error('Error fetching received orders:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch received orders', message: 'Failed to fetch received orders' });
  }
});

// ==================== FEEDBACK API ====================

app.post('/api/feedback', async (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const message = String(req.body?.message || '').trim();

  if (!name || !email || !message) {
    return res.status(400).json({ success: false, error: 'Name, email and message are required', message: 'Name, email and message are required' });
  }
  if (!/.+@.+\..+/.test(email)) {
    return res.status(400).json({ success: false, error: 'Invalid email address', message: 'Invalid email address' });
  }

  try {
    await new Feedback({ name, email, message }).save();
    return res.status(201).json({ success: true, message: 'Feedback submitted successfully' });
  } catch (error) {
    console.error('Feedback error:', error);
    return res.status(500).json({ success: false, error: 'Failed to submit feedback', message: 'Failed to submit feedback' });
  }
});

// Catch-all route for React (SPA) - local server only (Vercel serves the
// static build itself, so this must not swallow API 404s in serverless mode)
if (!process.env.VERCEL) {
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '../public/index.html'));
  });
}

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.setHeader('Content-Type', 'application/json');
  res.status(500).json({
    success: false,
    error: 'Something went wrong!',
    message: 'Something went wrong!'
  });
});

// Export the app so the SAME backend runs locally (backend/server.js)
// and as a Vercel serverless function (api/index.js). Only listen when
// executed directly, not when imported by the serverless entry point.
if (require.main === module) {
  const PORT = process.env.PORT || 5000;
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

module.exports = app;
