const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');

// Legacy prototype API retained for reference.
// The supported, authenticated API lives in ../backend (Express + Sequelize + JWT/RBAC).
// Every connection setting comes from the environment; copy .env.example to .env
// (ignored by git) and replace the YOUR_* placeholders.
const app = express();
const port = Number(process.env.PORT || 5000);
const allowedOrigin = process.env.CORS_ORIGIN || '*';

app.use(cors({ origin: allowedOrigin === '*' ? true : allowedOrigin.split(',').map((value) => value.trim()) }));
app.use(express.json());

// TiDB or MySQL connection pool.
const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'neuon_biodiversity',
  port: Number(process.env.DB_PORT || 3306),
  ssl: process.env.DB_SSL === 'true' ? { minVersion: 'TLSv1.2' } : undefined,
  waitForConnections: true,
  connectionLimit: Number(process.env.DB_CONNECTION_LIMIT || 10),
  queueLimit: 0
});

// Verify Database Connection on Startup
pool.getConnection()
  .then(conn => {
    console.log(`✅ Connected to ${process.env.DB_NAME || 'neuon_biodiversity'} successfully.`);
    conn.release();
  })
  .catch(err => {
    console.error('❌ Database connection failed. Is the database reachable? Error:', err.message);
  });


// ==========================================
// AUTHENTICATION ROUTES (Web & Mobile Login)
// ==========================================
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  try {
    // Selects full_name to match your database structure
    const [rows] = await pool.query(
      'SELECT id, full_name, email, role, password FROM users WHERE email = ?',
      [email]
    );

    if (rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const user = rows[0];

    // Password comparison
    if (user.password !== password) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Return user info, mapping your DB 'full_name' back to 'name' for the apps
    res.json({
      message: 'Login successful',
      user: {
        id: user.id,
        name: user.full_name,
        email: user.email,
        role: user.role
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Server authentication failed' });
  }
});

// ==========================================
// PLANT CATALOG ROUTES
// ==========================================

// GET all plants
app.get('/api/plants', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM plants ORDER BY created_at DESC');
    res.json(rows);
  } catch (error) {
    console.error('Error fetching plants:', error);
    res.status(500).json({ error: 'Failed to fetch plant catalog' });
  }
});

// POST a new plant
app.post('/api/plants', async (req, res) => {
  const { plant_code, common_name, scientific_name, family, conservation_status, description, image_url } = req.body;
  
  try {
    const [result] = await pool.query(
      `INSERT INTO plants (plant_code, common_name, scientific_name, family, conservation_status, description, image_url)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [plant_code, common_name, scientific_name, family, conservation_status, description, image_url]
    );
    res.status(201).json({ id: result.insertId, message: 'Plant species added successfully' });
  } catch (error) {
    console.error('Error adding plant:', error);
    res.status(500).json({ error: 'Failed to add plant to database' });
  }
});

// DELETE a plant
app.delete('/api/plants/:id', async (req, res) => {
  const { id } = req.params;
  try {
    await pool.query('DELETE FROM plants WHERE id = ?', [id]);
    res.json({ message: 'Plant removed successfully' });
  } catch (error) {
    console.error('Error deleting plant:', error);
    res.status(500).json({ error: 'Failed to delete plant' });
  }
});

// Start the Server
app.listen(port, '0.0.0.0', () => {
  console.log(`\n🚀 Backend API is running!`);
  console.log(`🌐 Local Web testing: http://localhost:${port}`);
  console.log(`📱 Mobile testing: Ensure your app fetches from http://<YOUR_IPV4_ADDRESS>:${port}\n`);
});