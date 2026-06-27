require('dotenv').config({ quiet: true });
const express = require('express');
const path = require('path');
const passport = require('passport');
const LocalStrategy = require('passport-local').Strategy;
const session = require('express-session');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const { v4: uuidv4 } = require('uuid');
const { ACCOMMODATION_RATES, calculateAccommodationPrice } = require('./accommodation-pricing');

const app = express();
const PORT = process.env.PORT || 3000;
const APP_BASE_URL = (process.env.APP_BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

let UserDB, AdminDB, BookingDB, ProductDB, OrderDB;

async function initApp() {
    const dbModule = require('./db');
    await dbModule.initDB();
    UserDB = dbModule.UserDB;
    AdminDB = dbModule.AdminDB;
    BookingDB = dbModule.BookingDB;
    ProductDB = dbModule.ProductDB;
    OrderDB = dbModule.OrderDB;
    
    if (await AdminDB.getAdminCount() === 0) {
        console.warn('No admin exists. Configure ADMIN_SETUP_TOKEN and use /admin-setup once.');
    }
}

// ─── Input Validation & Sanitization ───────

const sanitizeString = (str) => {
    if (typeof str !== 'string') return '';
    return str.trim().replace(/[<>'"]/g, '');
};

const sanitizeEmail = (email) => {
    if (typeof email !== 'string') return '';
    return email.trim().toLowerCase();
};

const validateProductInput = data => {
    const product = {
        name: sanitizeString(data.name),
        category: sanitizeString(data.category).toLowerCase(),
        price: Number.parseInt(data.price, 10),
        image: sanitizeString(data.image) || '/img/icons/campdalisanlogo.png',
        description: sanitizeString(data.description),
        badge: sanitizeString(data.badge) || null,
        badgeColor: sanitizeString(data.badgeColor) || null,
        originalPrice: data.originalPrice === '' || data.originalPrice == null ? null : Number.parseInt(data.originalPrice, 10),
        stock: Number.parseInt(data.stock, 10),
        active: data.active === true || data.active === 1 || data.active === '1'
    };
    const errors = [];
    if (product.name.length < 2) errors.push('Product name is required');
    if (product.category.length < 2) errors.push('Product category is required');
    if (!Number.isInteger(product.price) || product.price < 0) errors.push('Price must be a non-negative whole number');
    if (!Number.isInteger(product.stock) || product.stock < 0) errors.push('Stock must be a non-negative whole number');
    if (product.originalPrice !== null && (!Number.isInteger(product.originalPrice) || product.originalPrice < product.price)) {
        errors.push('Original price must be at least the selling price');
    }
    if (product.badgeColor && !/^(#[0-9a-f]{3,8}|var\(--[a-z0-9-]+\))$/i.test(product.badgeColor)) {
        errors.push('Badge color must be a hex color or CSS variable');
    }
    return { product, errors };
};

const publicUser = (user) => ({
    id: user.id, email: user.email, firstName: user.firstName,
    lastName: user.lastName, phone: user.phone || '', emailVerified: !!user.emailVerified
});

const isStrongEnoughPassword = password => typeof password === 'string' && password.length >= 8 && password.length <= 128;
const isValidDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

const validateBookingInput = (data) => {
    const errors = [];
    
    if (!data.name || data.name.trim().length < 2) {
        errors.push('Name must be at least 2 characters');
    }
    if (!data.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
        errors.push('Valid email required');
    }
    if (!data.phone || data.phone.trim().length < 7) {
        errors.push('Valid phone number required');
    }
    if (!data.stayType || !ACCOMMODATION_RATES[data.stayType]) {
        errors.push('Invalid stay type');
    }
    if (!isValidDate(data.checkIn)) {
        errors.push('Valid check-in date required');
    }
    if (!isValidDate(data.checkOut) || data.checkOut <= data.checkIn) {
        errors.push('Check-out must be after check-in');
    }
    if (data.stayType && ACCOMMODATION_RATES[data.stayType]) {
        const { minGuests, maxGuests, name } = ACCOMMODATION_RATES[data.stayType];
        if (!Number.isInteger(data.guests) || data.guests < minGuests || data.guests > maxGuests) {
            errors.push(`${name} requires ${minGuests === maxGuests ? minGuests : `${minGuests}-${maxGuests}`} guests`);
        }
    }
    if (!Number.isInteger(data.vehicles) || data.vehicles < 0 || data.vehicles > 20) {
        errors.push('Vehicles must be between 0 and 20');
    }
    
    return errors;
};

// ─── Email Configuration ────────────────────
const emailTransporter = nodemailer.createTransport({
    host: process.env.EMAIL_HOST || 'smtp.gmail.com',
    port: Number(process.env.EMAIL_PORT || 587),
    secure: Number(process.env.EMAIL_PORT || 587) === 465,
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASSWORD
    },
    tls: {
        rejectUnauthorized: true
    }
});

// Log email configuration status on startup
console.log('📧 Email configuration:', {
    host: process.env.EMAIL_HOST || 'smtp.gmail.com',
    port: process.env.EMAIL_PORT || 587,
    user: process.env.EMAIL_USER ? 'configured' : 'missing',
    hasPassword: !!process.env.EMAIL_PASSWORD && process.env.EMAIL_PASSWORD !== 'your_app_password'
});

// ─── Passport Strategies ────────────────────

// Local Strategy (Email/Password)
passport.use('local', new LocalStrategy({
    usernameField: 'email',
    passwordField: 'password'
}, async (email, password, done) => {
    try {
        const user = await UserDB.getByEmail(email);
        if (!user) {
            return done(null, false, { message: 'User not found' });
        }

        const isValidPassword = bcrypt.compareSync(password, user.password);
        if (!isValidPassword) {
            return done(null, false, { message: 'Invalid password' });
        }

        if (!user.emailVerified) {
            return done(null, false, { message: 'Please verify your email first' });
        }

        return done(null, { ...user, type: 'user' });
    } catch (err) {
        return done(err);
    }
}));

// ─── Serialize/Deserialize ────────────────────
passport.serializeUser((user, done) => {
    done(null, { id: user.id, type: user.type });
});

passport.deserializeUser(async (obj, done) => {
    try {
        if (obj.type === 'user') {
            const user = await UserDB.getById(obj.id);
            done(null, user ? { ...user, type: 'user' } : null);
        } else if (obj.type === 'admin') {
            const admin = await AdminDB.getById(obj.id);
            done(null, admin ? { ...admin, type: 'admin' } : null);
        } else {
            done(null, null);
        }
    } catch (err) {
        done(err);
    }
});

// ─── Middleware ─────────────────────────────
if (IS_PRODUCTION && !process.env.SESSION_SECRET) {
    throw new Error('SESSION_SECRET is required in production');
}
if (IS_PRODUCTION) app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));
app.use(session({
    secret: process.env.SESSION_SECRET || uuidv4(),
    resave: false,
    saveUninitialized: false,
    cookie: { 
        maxAge: 24 * 60 * 60 * 1000,
        secure: process.env.NODE_ENV === 'production',
        httpOnly: true,
        sameSite: 'strict'
    }
}));
app.use(passport.initialize());
app.use(passport.session());

// Small in-memory limiter suitable for one development/server process.
const attempts = new Map();
const rateLimit = (limit, windowMs) => (req, res, next) => {
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    const record = attempts.get(key);
    if (!record || record.resetAt <= now) {
        attempts.set(key, { count: 1, resetAt: now + windowMs });
        return next();
    }
    record.count += 1;
    if (record.count > limit) return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    next();
};

// Serve only browser assets. Never expose the database, source, package files, or env files.
for (const directory of ['css', 'js', 'vid']) {
    app.use(`/${directory}`, express.static(path.join(__dirname, directory), { dotfiles: 'deny', fallthrough: true }));
}
app.use('/img', express.static(path.join(__dirname, 'img'), { dotfiles: 'deny', fallthrough: true }));
// Product images are admin-configurable; always provide a valid visual fallback for missing files.
app.use('/img', (req, res) => {
    res.set('Cache-Control', 'public, max-age=300');
    res.sendFile(path.join(__dirname, 'img', 'icons', 'campdalisanlogo.png'));
});
app.get('/sw.js', (req, res) => {
    res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.sendFile(path.join(__dirname, 'sw.js'));
});

const emailIsConfigured = Boolean(
    process.env.EMAIL_USER && process.env.EMAIL_PASSWORD &&
    process.env.EMAIL_USER !== 'your_email@example.com' &&
    process.env.EMAIL_PASSWORD !== 'your_email_app_password'
);

const sendVerificationEmail = async (user) => {
    if (!emailIsConfigured) {
        throw new Error('Email delivery is not configured');
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = Math.floor(Date.now() / 1000) + (24 * 60 * 60);
    await UserDB.saveVerificationToken(user.id, tokenHash, expiresAt);

    const verificationLink = `${APP_BASE_URL}/api/user/verify-email?token=${encodeURIComponent(rawToken)}`;
    await emailTransporter.sendMail({
        from: `CampDalisan <${process.env.EMAIL_USER}>`,
        to: user.email,
        subject: 'Verify your CampDalisan account',
        text: `Welcome to CampDalisan, ${user.firstName}. Verify your email within 24 hours: ${verificationLink}`,
        html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#2d3428;max-width:560px;margin:auto">
            <h1 style="color:#2d4a22">Welcome to CampDalisan</h1>
            <p>Hello ${user.firstName},</p>
            <p>Please verify your email address before signing in. This link expires in 24 hours.</p>
            <p><a href="${verificationLink}" style="display:inline-block;padding:12px 20px;background:#2d4a22;color:#fff;text-decoration:none;border-radius:8px">Verify email address</a></p>
            <p style="font-size:12px;color:#666">If you did not create this account, you can ignore this message.</p>
        </div>`
    });
};

// ─── Auth Middleware ────────────────────────
const requireAuth = (req, res, next) => {
    if (req.isAuthenticated()) return next();
    res.redirect('/login');
};

const requireAdmin = (req, res, next) => {
    if (req.isAuthenticated() && req.user.type === 'admin') return next();
    if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Admin authentication required' });
    res.redirect('/login');
};

const requireUser = (req, res, next) => {
    if (req.isAuthenticated() && req.user.type === 'user') return next();
    if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'User authentication required' });
    res.redirect('/user/login');
};

// ─── Routes ─────────────────────────────────

// Public pages
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
for (const page of ['index.html', 'shop.html', 'cart.html', 'checkout.html', 'order-confirmation.html', 'offline.html', 'user-login.html', 'register.html', 'login.html']) {
    app.get(`/${page}`, (req, res) => res.sendFile(path.join(__dirname, page)));
}
const sendAuthPage = filename => (req, res) => {
    res.set('Cache-Control', 'no-store, max-age=0');
    res.sendFile(path.join(__dirname, filename));
};
app.get('/user/register', sendAuthPage('register.html'));
app.get('/user/login', sendAuthPage('user-login.html'));
app.get('/user/dashboard', requireUser, (req, res) => res.sendFile(path.join(__dirname, 'user-dashboard.html')));

app.get('/api/products', (req, res) => {
    res.json({ products: ProductDB.getAll(false) });
});

// Admin setup page (run once)
app.get('/admin-setup', async (req, res) => {
    if (!process.env.ADMIN_SETUP_TOKEN) return res.status(404).send('Admin setup is disabled');
    if (await AdminDB.getAdminCount() > 0) return res.status(404).send('Admin setup is complete');
    res.sendFile(path.join(__dirname, 'admin-setup.html'));
});

// Admin page - protected
app.get('/admin.html', (req, res) => {
    if (!req.isAuthenticated() || req.user.type !== 'admin') {
        return res.redirect('/login');
    }
    res.sendFile(path.join(__dirname, 'admin.html'));
});

// ─── ADMIN LOGIN (Local Auth) ────────────────

app.get('/login', (req, res) => {
    if (req.isAuthenticated() && req.user.type === 'admin') return res.redirect('/admin.html');
    res.set('Cache-Control', 'no-store, max-age=0');
    res.sendFile(path.join(__dirname, 'login.html'));
});

app.post('/api/admin/login', rateLimit(10, 15 * 60 * 1000), async (req, res) => {
    const { email, password } = req.body;
    
    try {
        const user = await AdminDB.getByEmail(sanitizeEmail(email));
        
        if (!user) {
            return res.status(401).json({ success: false, message: 'Invalid admin credentials' });
        }
        
        const match = await bcrypt.compare(password, user.password);
        
        if (!match) {
            return res.status(401).json({ success: false, message: 'Invalid admin credentials' });
        }
        
        // Set type to admin for session
        user.type = 'admin';
        
        req.login(user, (err) => {
            if (err) return res.status(500).json({ success: false, message: 'Login failed' });
            res.json({ success: true, message: 'Admin login successful' });
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// Create admin endpoint (for setup)
app.post('/api/admin/create', async (req, res) => {
    const { email, password } = req.body;
    const setupToken = req.get('x-admin-setup-token') || req.body.setupToken;
    
    if (!process.env.ADMIN_SETUP_TOKEN || setupToken !== process.env.ADMIN_SETUP_TOKEN) {
        return res.status(403).json({ error: 'Invalid admin setup token' });
    }
    if (await AdminDB.getAdminCount() > 0) return res.status(403).json({ error: 'Admin setup is already complete' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sanitizeEmail(email)) || !isStrongEnoughPassword(password)) {
        return res.status(400).json({ error: 'Valid email and password of at least 8 characters required' });
    }
    
    try {
        const id = await AdminDB.create(sanitizeEmail(email), password);
        res.json({ success: true, message: 'Admin created', id });
    } catch (err) {
        if (err.message.includes('UNIQUE')) {
            res.status(400).json({ error: 'Admin already exists' });
        } else {
            res.status(500).json({ error: err.message });
        }
    }
});

// Admin password reset
app.post('/api/admin/reset-request', rateLimit(5, 15 * 60 * 1000), async (req, res) => {
    const { email } = req.body;
    
    try {
        const admin = await AdminDB.getByEmail(sanitizeEmail(email));
        if (!admin) {
            return res.json({ success: true, message: 'If the account exists, a reset link has been sent' });
        }
        
        // Generate reset token
        const crypto = require('crypto');
        const resetToken = crypto.randomBytes(32).toString('hex');
        const expires = new Date(Date.now() + 3600000); // 1 hour
        
        await AdminDB.saveResetToken(admin.email, resetToken, expires);
        
        // Send reset email
        const resetLink = `${APP_BASE_URL}/admin-reset?token=${resetToken}`;
        const mailOptions = {
            from: process.env.EMAIL_USER,
            to: admin.email,
            subject: 'CampDalisan Admin Password Reset',
            html: `<p>Click <a href="${resetLink}">here</a> to reset your admin password.</p>`
        };
        
        try {
            await emailTransporter.sendMail(mailOptions);
            res.json({ success: true, message: 'If the account exists, a reset link has been sent' });
        } catch (mailErr) {
            console.error('Admin reset email failed:', mailErr.message);
            res.status(503).json({ error: 'Unable to send reset email' });
        }
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/admin-reset', (req, res) => {
    res.sendFile(path.join(__dirname, 'admin-reset.html'));
});

app.post('/api/admin/reset-password', async (req, res) => {
    const { token, password } = req.body;
    
    try {
        if (!isStrongEnoughPassword(password)) return res.status(400).json({ error: 'Password must be 8-128 characters' });
        const admin = await AdminDB.verifyResetToken(token);
        if (!admin) {
            return res.status(400).json({ error: 'Invalid or expired token' });
        }
        
        await AdminDB.updatePassword(admin.email, password);
        await AdminDB.deleteResetToken(token);
        res.json({ success: true, message: 'Password updated successfully' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.get('/admin', requireAdmin, (req, res) => res.redirect('/admin.html'));

// ─── USER AUTH & PROFILE ───────────────────
app.post('/api/user/register', rateLimit(5, 15 * 60 * 1000), async (req, res) => {
    const email = sanitizeEmail(req.body.email);
    const firstName = sanitizeString(req.body.firstName);
    const lastName = sanitizeString(req.body.lastName);
    const phone = sanitizeString(req.body.phone);
    const password = req.body.password;

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || firstName.length < 2 || lastName.length < 2 || !isStrongEnoughPassword(password)) {
        return res.status(400).json({ error: 'Valid name, email, and password of at least 8 characters required' });
    }
    if (!emailIsConfigured) {
        return res.status(503).json({
            error: 'Email verification is not configured. Add the SMTP settings before creating user accounts.'
        });
    }
    try {
        const existingUser = await UserDB.getByEmail(email);
        if (existingUser?.emailVerified) {
            return res.status(409).json({ error: 'An account with that email already exists' });
        }

        let user = existingUser;
        if (!user) {
            const userId = await UserDB.create(email, password, firstName, lastName, phone);
            user = await UserDB.getById(userId);
        }

        try {
            await sendVerificationEmail(user);
        } catch (emailError) {
            console.error('Verification email failed:', emailError.message);
            return res.status(503).json({
                error: 'Your account is pending verification, but the email could not be sent. Check the email settings and use Resend verification.'
            });
        }
        res.status(existingUser ? 200 : 201).json({
            success: true,
            requiresVerification: true,
            message: 'Check your email and verify your account before signing in.'
        });
    } catch (err) {
        console.error('Registration error:', err.message);
        res.status(500).json({ error: 'Unable to create account' });
    }
});

app.post('/api/user/resend-verification', rateLimit(3, 15 * 60 * 1000), async (req, res) => {
    const email = sanitizeEmail(req.body.email);
    const genericMessage = 'If that address has an unverified account, a new verification email has been sent.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: 'Enter a valid email address' });
    }

    try {
        const user = await UserDB.getByEmail(email);
        if (!user || user.emailVerified) return res.json({ success: true, message: genericMessage });
        await sendVerificationEmail(user);
        res.json({ success: true, message: genericMessage });
    } catch (err) {
        console.error('Resend verification failed:', err.message);
        res.status(503).json({ error: 'Verification email could not be sent. Please try again later.' });
    }
});

app.get('/api/user/verify-email', async (req, res) => {
    try {
        const token = typeof req.query.token === 'string' ? req.query.token : '';
        if (!/^[a-f0-9]{64}$/i.test(token)) return res.redirect('/verify-email.html?status=invalid');
        const user = await UserDB.verifyEmailByToken(token);
        res.redirect(`/verify-email.html?status=${user ? 'success' : 'invalid'}`);
    } catch (err) {
        res.redirect('/verify-email.html?status=error');
    }
});
app.get('/verify-email.html', (req, res) => res.sendFile(path.join(__dirname, 'verify-email.html')));

app.post('/api/user/login', rateLimit(10, 15 * 60 * 1000), (req, res, next) => {
    req.body.email = sanitizeEmail(req.body.email);
    passport.authenticate('local', (err, user, info) => {
        if (err) return next(err);
        if (!user) return res.status(401).json({ message: info?.message || 'Invalid email or password' });
        req.login(user, loginErr => loginErr ? next(loginErr) : res.json({ success: true, user: publicUser(user) }));
    })(req, res, next);
});

app.get('/api/user', (req, res) => {
    if (!req.isAuthenticated() || req.user.type !== 'user') return res.status(401).json({ error: 'Not authenticated' });
    res.json(publicUser(req.user));
});
app.get('/api/user/profile', requireUser, (req, res) => res.json(publicUser(req.user)));
app.put('/api/user/profile', requireUser, async (req, res) => {
    const firstName = sanitizeString(req.body.firstName);
    const lastName = sanitizeString(req.body.lastName);
    const phone = sanitizeString(req.body.phone);
    if (firstName.length < 2 || lastName.length < 2) return res.status(400).json({ error: 'First and last name must be at least 2 characters' });
    await UserDB.updateProfile(req.user.id, firstName, lastName, phone);
    res.json({ success: true });
});
app.post('/api/user/password', requireUser, rateLimit(5, 15 * 60 * 1000), async (req, res) => {
    if (!bcrypt.compareSync(req.body.currentPassword || '', req.user.password)) return res.status(400).json({ error: 'Current password is incorrect' });
    if (!isStrongEnoughPassword(req.body.newPassword)) return res.status(400).json({ error: 'New password must be 8-128 characters' });
    await UserDB.updatePassword(req.user.id, req.body.newPassword);
    res.json({ success: true });
});
const logout = (req, res, destination) => req.logout(() => req.session.destroy(() => res.redirect(destination)));
app.get('/user/logout', (req, res) => logout(req, res, '/'));
app.get('/logout', (req, res) => logout(req, res, '/login'));

// ─── BOOKING ROUTES ────────────────────────

app.get('/api/user/bookings', requireUser, async (req, res) => {
    try {
        const bookings = await BookingDB.getByUserId(req.user.id);
        res.json({ bookings });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/user/bookings', requireUser, async (req, res) => {
    try {
        const { stayType, checkIn, checkOut, guests, vehicles, notes } = req.body;
        const inputData = {
            name: `${req.user.firstName} ${req.user.lastName}`, email: req.user.email,
            phone: req.user.phone || '', stayType, checkIn, checkOut,
            guests: Number.parseInt(guests, 10) || 0, vehicles: Number.parseInt(vehicles, 10) || 0,
            notes: sanitizeString(notes)
        };
        const errors = validateBookingInput(inputData);
        if (errors.length) return res.status(400).json({ error: errors.join(', ') });
        const quote = calculateAccommodationPrice(inputData);
        const bookingId = 'CD-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).substring(2, 6).toUpperCase();

        const booking = {
            id: bookingId,
            userId: req.user.id,
            name: `${req.user.firstName} ${req.user.lastName}`,
            email: req.user.email,
            phone: req.user.phone,
            stayType: inputData.stayType,
            checkIn: inputData.checkIn,
            checkOut: inputData.checkOut || '',
            guests: inputData.guests,
            vehicles: inputData.vehicles,
            status: 'pending',
            notes: inputData.notes,
            ...quote
        };

        await BookingDB.create(booking);
        res.json({ success: true, booking });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Public booking (no auth required)
app.post('/api/public/booking', rateLimit(10, 60 * 60 * 1000), async (req, res) => {
    try {
        const { id, name, email, phone, stayType, checkIn, checkOut, guests, vehicles, status, notes, userId } = req.body;
        
        // Validate and sanitize input
        const inputData = {
            name: sanitizeString(name),
            email: sanitizeEmail(email),
            phone: sanitizeString(phone),
            stayType,
            checkIn,
            checkOut,
            guests: parseInt(guests) || 0,
            vehicles: parseInt(vehicles) || 0,
            status,
            notes: sanitizeString(notes),
            userId: req.isAuthenticated() && req.user.type === 'user' ? req.user.id : null
        };
        
        const errors = validateBookingInput(inputData);
        if (errors.length > 0) {
            return res.status(400).json({ error: errors.join(', ') });
        }
        const quote = calculateAccommodationPrice(inputData);

        const bookingId = 'CD-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).substring(2, 6).toUpperCase();
        
        const booking = {
            id: bookingId,
            userId: inputData.userId,
            name: inputData.name,
            email: inputData.email,
            phone: inputData.phone,
            stayType: inputData.stayType,
            checkIn: inputData.checkIn,
            checkOut: inputData.checkOut || '',
            guests: inputData.guests,
            vehicles: inputData.vehicles,
            status: 'pending',
            notes: inputData.notes,
            ...quote
        };

        await BookingDB.create(booking);
        res.json({ success: true, booking });
    } catch (err) {
        console.error('Public booking error:', err);
        res.status(500).json({ error: err.message });
    }
});

// Admin bookings
app.get('/api/admin/bookings', requireAdmin, async (req, res) => {
    try {
        let bookings = await BookingDB.getAll();
        if (!bookings) bookings = [];
        res.json({ bookings });
    } catch (err) {
        console.error('Error fetching bookings:', err);
        res.status(500).json({ error: err.message, bookings: [] });
    }
});

app.put('/api/admin/bookings/:id', requireAdmin, async (req, res) => {
    try {
        const { status } = req.body;
        if (!['pending', 'confirmed', 'completed', 'cancelled'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
        const updated = await BookingDB.updateStatus(req.params.id, status);
        if (!updated) return res.status(404).json({ error: 'Booking not found' });
        res.json({ success: true, message: 'Booking updated' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Create new booking (admin)
app.post('/api/admin/bookings', requireAdmin, async (req, res) => {
    try {
        const { name, email, phone, stayType, checkIn, checkOut, guests, vehicles, status, notes } = req.body;
        
        const validStayTypes = Object.keys(ACCOMMODATION_RATES);
        if (!name || !email || !stayType || !checkIn || !guests) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        if (typeof name !== 'string' || name.trim().length < 2) {
            return res.status(400).json({ error: 'Name must be at least 2 characters' });
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return res.status(400).json({ error: 'Valid email required' });
        }
        if (!validStayTypes.includes(stayType)) {
            return res.status(400).json({ error: 'Invalid stay type' });
        }
        if (typeof checkIn !== 'string' || !checkIn) {
            return res.status(400).json({ error: 'Valid check-in date required' });
        }
        const guestCount = parseInt(guests, 10);
        const vehicleCount = vehicles ? parseInt(vehicles, 10) : 0;
        if (isNaN(vehicleCount) || vehicleCount < 0 || vehicleCount > 20) {
            return res.status(400).json({ error: 'Vehicles must be between 0 and 20' });
        }
        if (status && !['pending', 'confirmed', 'cancelled'].includes(status)) {
            return res.status(400).json({ error: 'Invalid status' });
        }
        let quote;
        try {
            quote = calculateAccommodationPrice({ stayType, checkIn, checkOut, guests: guestCount });
        } catch (error) {
            return res.status(400).json({ error: error.message });
        }
        
        const bookingId = 'CD-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).substring(2, 6).toUpperCase();
        
        const booking = {
            id: bookingId,
            userId: null,
            name: sanitizeString(name),
            email: sanitizeEmail(email),
            phone: sanitizeString(phone),
            stayType,
            checkIn,
            checkOut: checkOut || '',
            guests: guestCount,
            vehicles: vehicleCount,
            status: status || 'pending',
            notes: sanitizeString(notes),
            ...quote
        };

        await BookingDB.create(booking);
        res.json({ success: true, booking });
    } catch (err) {
        console.error('Create booking error:', err);
        res.status(500).json({ error: err.message });
    }
});

// Delete booking (admin)
app.delete('/api/admin/bookings/:id', requireAdmin, async (req, res) => {
    try {
        const deleted = await BookingDB.delete(req.params.id);
        if (!deleted) return res.status(404).json({ error: 'Booking not found' });
        res.json({ success: true, message: 'Booking deleted' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Send confirmation email (admin)
app.post('/api/admin/bookings/:id/send-email', requireAdmin, async (req, res) => {
    try {
        const booking = await BookingDB.getById(req.params.id);
        if (!booking) {
            return res.status(404).json({ error: 'Booking not found' });
        }

        const stayLabels = {
            'tent_overnight': 'Tent Fetching',
            'overnight': 'Couple Guests Exclusive — Solo Camp',
            'cabin': 'Solo Group'
        };
        
        const stayTypeLabel = stayLabels[booking.stayType] || booking.stayType;
        const statusLabel = booking.status.charAt(0).toUpperCase() + booking.status.slice(1);
        const bookingStatusStyles = {
            pending: { background: '#fff3cd', color: '#856404', heading: '⏳ Pending Review' },
            confirmed: { background: '#d4edda', color: '#155724', heading: '✅ Booking Confirmed!' },
            completed: { background: '#d1ecf1', color: '#0c5460', heading: '🏕️ Stay Completed' },
            cancelled: { background: '#f8d7da', color: '#721c24', heading: '❌ Booking Cancelled' }
        };
        const bookingStatusStyle = bookingStatusStyles[booking.status] || bookingStatusStyles.pending;

        const emailSubject = `Your CampDalisan Booking ${booking.id} - ${statusLabel}`;
        
        const emailHtml = `
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Booking Confirmation - CampDalisan</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background: #f5f5f5;">
    <div style="background: #fff; border-radius: 12px; padding: 32px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
        <div style="text-align: center; margin-bottom: 24px;">
            <h1 style="color: #2D4A22; margin: 0; font-size: 28px;">⛺ CampDalisan</h1>
            <p style="color: #666; margin: 4px 0 0 0; font-size: 14px;">Gabaldon, Nueva Ecija</p>
        </div>
        
        <div style="text-align: center; margin-bottom: 24px; padding: 20px; background: ${bookingStatusStyle.background}; border-radius: 8px;">
            <h2 style="margin: 0; color: ${bookingStatusStyle.color};">${bookingStatusStyle.heading}</h2>
        </div>

        <h3 style="color: #2D4A22; border-bottom: 2px solid #2D4A22; padding-bottom: 8px; margin-bottom: 16px;">Booking Details</h3>
        
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 24px;">
            <tr>
                <td style="padding: 8px 0; color: #666; font-weight: 500;">Booking ID</td>
                <td style="padding: 8px 0; text-align: right; font-family: monospace;">${booking.id}</td>
            </tr>
            <tr>
                <td style="padding: 8px 0; color: #666; font-weight: 500;">Status</td>
                <td style="padding: 8px 0; text-align: right;">${statusLabel}</td>
            </tr>
            <tr>
                <td style="padding: 8px 0; color: #666; font-weight: 500;">Guest Name</td>
                <td style="padding: 8px 0; text-align: right;">${booking.name}</td>
            </tr>
            <tr>
                <td style="padding: 8px 0; color: #666; font-weight: 500;">Email</td>
                <td style="padding: 8px 0; text-align: right;">${booking.email}</td>
            </tr>
            <tr>
                <td style="padding: 8px 0; color: #666; font-weight: 500;">Phone</td>
                <td style="padding: 8px 0; text-align: right;">${booking.phone || '-'}</td>
            </tr>
            <tr>
                <td style="padding: 8px 0; color: #666; font-weight: 500;">Stay Type</td>
                <td style="padding: 8px 0; text-align: right;">${stayTypeLabel}</td>
            </tr>
            <tr>
                <td style="padding: 8px 0; color: #666; font-weight: 500;">Check-in</td>
                <td style="padding: 8px 0; text-align: right;">${booking.checkIn}</td>
            </tr>
            <tr>
                <td style="padding: 8px 0; color: #666; font-weight: 500;">Check-out</td>
                <td style="padding: 8px 0; text-align: right;">${booking.checkOut || 'Day use'}</td>
            </tr>
            <tr>
                <td style="padding: 8px 0; color: #666; font-weight: 500;">Guests</td>
                <td style="padding: 8px 0; text-align: right;">${booking.guests}${booking.vehicles ? ` (+${booking.vehicles} vehicle)` : ''}</td>
            </tr>
            ${booking.totalPrice != null ? `
            <tr>
                <td style="padding: 8px 0; color: #666; font-weight: 500;">Pricing</td>
                <td style="padding: 8px 0; text-align: right;">${booking.pricingLabel || '-'}</td>
            </tr>
            <tr>
                <td style="padding: 8px 0; color: #666; font-weight: 500;">Total</td>
                <td style="padding: 8px 0; text-align: right; font-weight: 700; color: #2D4A22;">${booking.totalPrice === 0 ? 'FREE' : `₱${booking.totalPrice.toLocaleString()}`}</td>
            </tr>
            ` : ''}
        </table>

        ${booking.notes ? `
        <div style="background: #f8f9fa; padding: 16px; border-radius: 8px; margin-bottom: 24px;">
            <strong style="color: #666;">Notes:</strong>
            <p style="margin: 8px 0 0 0;">${booking.notes}</p>
        </div>
        ` : ''}

        <div style="text-align: center; padding: 20px; background: #2D4A22; border-radius: 8px; color: #fff;">
            <h3 style="margin: 0 0 8px 0;">Thank You for Choosing CampDalisan!</h3>
            <p style="margin: 0; font-size: 14px; opacity: 0.9;">We look forward to welcoming you to Gabaldon, Nueva Ecija.</p>
        </div>

        <div style="text-align: center; margin-top: 24px; color: #999; font-size: 12px;">
            <p>Questions? Contact us at campdalisan@gmail.com</p>
            <p>© 2026 CampDalisan. All rights reserved.</p>
        </div>
    </div>
</body>
</html>
        `;

        const mailOptions = {
            from: process.env.EMAIL_USER || 'campdalisan@gmail.com',
            to: booking.email,
            subject: emailSubject,
            html: emailHtml
        };

        console.log('📧 Attempting to send email to:', booking.email);
        
        try {
            await emailTransporter.sendMail(mailOptions);
            console.log('✅ Email sent successfully');
            res.json({ success: true, message: 'Email sent successfully' });
        } catch (emailErr) {
            console.error('📧 Email send failed:', emailErr.message);
            if (emailErr.code === 'EAUTH' || emailErr.message.includes('Invalid credentials')) {
                res.status(500).json({ error: 'Email not configured. Please add a valid Gmail app password in .env file.' });
            } else if (emailErr.code === 'ECONNECTION' || emailErr.message.includes('connect')) {
                res.status(500).json({ error: 'Cannot connect to email server. Check SMTP configuration.' });
            } else {
                res.status(500).json({ error: 'Email sending failed: ' + emailErr.message });
            }
        }
    } catch (err) {
        console.error('Send email error:', err);
        res.status(500).json({ error: err.message });
    }
});

// Admin users
app.get('/api/admin/users', requireAdmin, async (req, res) => {
    try {
        const users = await UserDB.getAll();
        const bookings = await BookingDB.getAll();
        
        const usersWithBookings = users.map(u => ({
            ...u,
            bookingCount: bookings.filter(b => b.userId === u.id).length
        }));
        
        res.json({ users: usersWithBookings });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/admin/users', requireAdmin, async (req, res) => {
    const email = sanitizeEmail(req.body.email);
    const firstName = sanitizeString(req.body.firstName);
    const lastName = sanitizeString(req.body.lastName);
    const phone = sanitizeString(req.body.phone);
    const password = req.body.password;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || firstName.length < 2 || lastName.length < 2 || !isStrongEnoughPassword(password)) {
        return res.status(400).json({ error: 'Valid first name, last name, email, and password of 8-128 characters required' });
    }
    try {
        if (await UserDB.getByEmail(email)) return res.status(409).json({ error: 'A user with that email already exists' });
        const id = await UserDB.create(email, password, firstName, lastName, phone);
        await UserDB.verifyEmail(id);
        res.status(201).json({ success: true, user: publicUser(await UserDB.getById(id)) });
    } catch (err) {
        console.error('Admin create user error:', err.message);
        res.status(500).json({ error: 'Unable to create user' });
    }
});

app.delete('/api/admin/users/:id', requireAdmin, async (req, res) => {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid user ID' });
    try {
        const user = await UserDB.getById(id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        if (await AdminDB.getByEmail(user.email)) {
            return res.status(409).json({ error: 'Revoke this user’s administrator role before removing the user account' });
        }
        if (!await UserDB.delete(id)) return res.status(404).json({ error: 'User not found' });
        res.json({ success: true, message: 'User removed; booking and order history was preserved' });
    } catch (err) {
        console.error('Admin delete user error:', err.message);
        res.status(500).json({ error: 'Unable to remove user' });
    }
});

app.get('/api/admin/roles', requireAdmin, async (req, res) => {
    const admins = (await AdminDB.getAll()).map(admin => ({
        ...admin,
        current: String(admin.id) === String(req.user.id)
    }));
    res.json({ admins });
});

app.post('/api/admin/roles', requireAdmin, async (req, res) => {
    const email = sanitizeEmail(req.body.email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Valid user email required' });
    try {
        if (await AdminDB.getByEmail(email)) return res.status(409).json({ error: 'That user already has administrator access' });
        const user = await UserDB.getByEmail(email);
        if (!user) return res.status(404).json({ error: 'Create the user account before granting administrator access' });
        if (!user.emailVerified) return res.status(400).json({ error: 'The user email must be verified first' });
        const id = await AdminDB.createFromUser(user);
        res.status(201).json({ success: true, admin: { id, email: user.email, displayName: `${user.firstName} ${user.lastName}`.trim() } });
    } catch (err) {
        console.error('Grant admin role error:', err.message);
        res.status(500).json({ error: 'Unable to grant administrator access' });
    }
});

app.delete('/api/admin/roles/:id', requireAdmin, async (req, res) => {
    const id = req.params.id;
    if (String(id) === String(req.user.id)) return res.status(400).json({ error: 'You cannot remove your own administrator access' });
    try {
        const admin = await AdminDB.getById(id);
        if (!admin) return res.status(404).json({ error: 'Administrator not found' });
        if (await AdminDB.getAdminCount() <= 1) return res.status(400).json({ error: 'The last administrator cannot be removed' });
        await AdminDB.delete(id);
        res.json({ success: true, message: 'Administrator access removed' });
    } catch (err) {
        console.error('Revoke admin role error:', err.message);
        res.status(500).json({ error: 'Unable to remove administrator access' });
    }
});

// ─── ADMIN PRODUCT MANAGEMENT ───────────────
app.get('/api/admin/products', requireAdmin, (req, res) => {
    res.json({ products: ProductDB.getAll(true) });
});

app.post('/api/admin/products', requireAdmin, (req, res) => {
    const { product, errors } = validateProductInput(req.body);
    if (errors.length) return res.status(400).json({ error: errors.join(', ') });
    const created = ProductDB.create(product);
    res.status(201).json({ success: true, product: created });
});

app.put('/api/admin/products/:id', requireAdmin, (req, res) => {
    const id = Number.parseInt(req.params.id, 10);
    const { product, errors } = validateProductInput(req.body);
    if (!Number.isInteger(id) || errors.length) return res.status(400).json({ error: errors.join(', ') || 'Invalid product ID' });
    const updated = ProductDB.update(id, product);
    if (!updated) return res.status(404).json({ error: 'Product not found' });
    res.json({ success: true, product: updated });
});

app.delete('/api/admin/products/:id', requireAdmin, (req, res) => {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid product ID' });
    if (!ProductDB.deactivate(id)) return res.status(404).json({ error: 'Product not found' });
    res.json({ success: true, message: 'Product deactivated' });
});

app.delete('/api/admin/products/:id/permanent', requireAdmin, (req, res) => {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid product ID' });
    if (!ProductDB.delete(id)) return res.status(404).json({ error: 'Product not found' });
    res.json({ success: true, message: 'Product permanently deleted' });
});

// ─── ADMIN SHOP ORDER MANAGEMENT ───────────

app.get('/api/admin/orders', requireAdmin, async (req, res) => {
    try {
        const orders = await OrderDB.getAll();
        res.json({ orders });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/admin/orders/:id', requireAdmin, async (req, res) => {
    try {
        const { status } = req.body;
        if (!status || !['pending', 'processing', 'shipped', 'delivered', 'cancelled'].includes(status)) {
            return res.status(400).json({ error: 'Valid status required (pending, processing, shipped, delivered, cancelled)' });
        }
        const updated = await OrderDB.updateStatus(req.params.id, status);
        if (!updated) return res.status(404).json({ error: 'Order not found' });
        res.json({ success: true, message: 'Order updated' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/admin/orders/:id/send-email', requireAdmin, async (req, res) => {
    try {
        const order = await OrderDB.getById(req.params.id);
        if (!order) {
            return res.status(404).json({ error: 'Order not found' });
        }

        const statusLabels = {
            pending: 'Pending',
            processing: 'Processing',
            shipped: 'Shipped',
            delivered: 'Delivered',
            cancelled: 'Cancelled'
        };
        const statusLabel = statusLabels[order.status] || order.status;

        const itemsHtml = order.items.map(item => `
            <tr>
                <td style="padding: 8px 0; border-bottom: 1px solid #eee;">${item.name}</td>
                <td style="padding: 8px 0; border-bottom: 1px solid #eee; text-align: center;">${item.qty}</td>
                <td style="padding: 8px 0; border-bottom: 1px solid #eee; text-align: right;">₱${(item.price * item.qty).toLocaleString()}</td>
            </tr>
        `).join('');

        const statusColors = {
            pending: { bg: '#fff3cd', color: '#856404' },
            processing: { bg: '#fff3cd', color: '#FF8C00' },
            shipped: { bg: '#e3f2fd', color: '#1E90FF' },
            delivered: { bg: '#e8f5e9', color: '#4CAF50' },
            cancelled: { bg: '#ffebee', color: '#E53935' }
        };

        const statusColor = statusColors[order.status] || { bg: '#fff3cd', color: '#856404' };

        const emailHtml = `
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Order Update - CampDalisan</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background: #f5f5f5;">
    <div style="background: #fff; border-radius: 12px; padding: 32px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
        <div style="text-align: center; margin-bottom: 24px;">
            <h1 style="color: #2D4A22; margin: 0; font-size: 28px;">⛺ CampDalisan</h1>
            <p style="color: #666; margin: 4px 0 0 0; font-size: 14px;">Gabaldon, Nueva Ecija</p>
        </div>
        
        <div style="text-align: center; margin-bottom: 24px; padding: 20px; background: ${statusColor.bg}; border-radius: 8px;">
            <h2 style="margin: 0; color: ${statusColor.color};">Your order is ${statusLabel}</h2>
        </div>

        <h3 style="color: #2D4A22; border-bottom: 2px solid #2D4A22; padding-bottom: 8px; margin-bottom: 16px;">Order Details</h3>
        
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 24px;">
            <tr>
                <td style="padding: 8px 0; color: #666; font-weight: 500;">Order ID</td>
                <td style="padding: 8px 0; text-align: right; font-family: monospace;">${order.id}</td>
            </tr>
            <tr>
                <td style="padding: 8px 0; color: #666; font-weight: 500;">Customer</td>
                <td style="padding: 8px 0; text-align: right;">${order.firstName || ''} ${order.lastName || ''}</td>
            </tr>
            <tr>
                <td style="padding: 8px 0; color: #666; font-weight: 500;">Email</td>
                <td style="padding: 8px 0; text-align: right;">${order.email || '-'}</td>
            </tr>
            <tr>
                <td style="padding: 8px 0; color: #666; font-weight: 500;">Phone</td>
                <td style="padding: 8px 0; text-align: right;">${order.phone || '-'}</td>
            </tr>
            <tr>
                <td style="padding: 8px 0; color: #666; font-weight: 500;">Address</td>
                <td style="padding: 8px 0; text-align: right;">${order.address || '-'}</td>
            </tr>
        </table>

        <h3 style="color: #2D4A22; border-bottom: 2px solid #2D4A22; padding-bottom: 8px; margin-bottom: 16px;">Items</h3>
        
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 24px;">
            <thead>
                <tr style="border-bottom: 2px solid #2D4A22;">
                    <th style="text-align: left; padding: 8px 0; color: #666; font-weight: 500;">Product</th>
                    <th style="text-align: center; padding: 8px 0; color: #666; font-weight: 500;">Qty</th>
                    <th style="text-align: right; padding: 8px 0; color: #666; font-weight: 500;">Price</th>
                </tr>
            </thead>
            <tbody>
                ${itemsHtml}
            </tbody>
        </table>

        <table style="width: 100%; border-collapse: collapse; margin-bottom: 24px;">
            <tr>
                <td style="padding: 8px 0; color: #666; font-weight: 500;">Subtotal</td>
                <td style="padding: 8px 0; text-align: right;">₱${(order.subtotal || 0).toLocaleString()}</td>
            </tr>
            <tr>
                <td style="padding: 8px 0; color: #666; font-weight: 500;">Shipping</td>
                <td style="padding: 8px 0; text-align: right;">₱${(order.shipping || 0).toLocaleString()}</td>
            </tr>
            <tr>
                <td style="padding: 8px 0; font-weight: 700; color: #2D4A22;">Total</td>
                <td style="padding: 8px 0; text-align: right; font-weight: 700; color: #2D4A22;">₱${(order.total || 0).toLocaleString()}</td>
            </tr>
        </table>

        ${order.notes ? `
        <div style="background: #f8f9fa; padding: 16px; border-radius: 8px; margin-bottom: 24px;">
            <strong style="color: #666;">Notes:</strong>
            <p style="margin: 8px 0 0 0;">${order.notes}</p>
        </div>
        ` : ''}

        <div style="text-align: center; padding: 20px; background: #2D4A22; border-radius: 8px; color: #fff;">
            <h3 style="margin: 0 0 8px 0;">Thank You for Your Order!</h3>
            <p style="margin: 0; font-size: 14px; opacity: 0.9;">We look forward to serving you.</p>
        </div>

        <div style="text-align: center; margin-top: 24px; color: #999; font-size: 12px;">
            <p>Questions? Contact us at campdalisan@gmail.com</p>
            <p>© 2026 CampDalisan. All rights reserved.</p>
        </div>
    </div>
</body>
</html>
        `;

        const mailOptions = {
            from: process.env.EMAIL_USER || 'campdalisan@gmail.com',
            to: order.email,
            subject: `Your CampDalisan Order ${order.id} - ${statusLabel}`,
            html: emailHtml
        };

        try {
            await emailTransporter.sendMail(mailOptions);
            console.log('✅ Order status email sent successfully');
            res.json({ success: true, message: 'Email sent successfully' });
        } catch (emailErr) {
            console.error('📧 Email send failed:', emailErr.message);
            res.status(500).json({ error: 'Email sending failed: ' + emailErr.message });
        }
    } catch (err) {
        console.error('Send order email error:', err);
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/admin/orders/:id', requireAdmin, async (req, res) => {
    try {
        const deleted = await OrderDB.delete(req.params.id);
        if (!deleted) return res.status(404).json({ error: 'Order not found' });
        res.json({ success: true, message: 'Order deleted' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Public checkout - creates order from cart
app.post('/api/public/checkout', rateLimit(10, 60 * 60 * 1000), async (req, res) => {
    try {
        const { items, email, customer } = req.body;

        if (!items || !Array.isArray(items) || items.length === 0) {
            return res.status(400).json({ error: 'Cart is empty' });
        }

        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return res.status(400).json({ error: 'Valid email required' });
        }

        if (items.length > 50) return res.status(400).json({ error: 'Too many cart items' });
        const orderId = 'ORD-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).substring(2, 6).toUpperCase();
        const publicToken = crypto.randomBytes(24).toString('hex');
        const cleanCustomer = {
            firstName: sanitizeString(customer?.firstName), lastName: sanitizeString(customer?.lastName),
            phone: sanitizeString(customer?.phone), address: sanitizeString(customer?.address), notes: sanitizeString(customer?.notes)
        };

        const orderBase = {
            id: orderId,
            userId: req.isAuthenticated() && req.user.type === 'user' ? req.user.id : null,
            email: sanitizeEmail(email),
            firstName: cleanCustomer.firstName,
            lastName: cleanCustomer.lastName,
            phone: cleanCustomer.phone,
            address: cleanCustomer.address,
            notes: cleanCustomer.notes,
            status: 'pending',
            publicToken,
            paymentMethod: req.body.paymentMethod === 'cod' ? 'cod' : 'cod'
        };

        let order;
        try {
            order = OrderDB.createWithStock(orderBase, items);
        } catch (stockError) {
            return res.status(409).json({ error: stockError.message });
        }
        const { items: validatedItems, subtotal, shipping, total } = order;
        req.session.lastOrderAccess = { id: orderId, token: publicToken };

        // Send order confirmation email
        const emailSubject = `Your CampDalisan Order ${orderId} - Pending Review`;
        const itemsHtml = validatedItems.map(item => `
            <tr>
                <td style="padding: 8px 0; border-bottom: 1px solid #eee;">${item.name}</td>
                <td style="padding: 8px 0; border-bottom: 1px solid #eee; text-align: center;">${item.qty}</td>
                <td style="padding: 8px 0; border-bottom: 1px solid #eee; text-align: right;">₱${(item.price * item.qty).toLocaleString()}</td>
            </tr>
        `).join('');

        const emailHtml = `
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Order Confirmation - CampDalisan</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background: #f5f5f5;">
    <div style="background: #fff; border-radius: 12px; padding: 32px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
        <div style="text-align: center; margin-bottom: 24px;">
            <h1 style="color: #2D4A22; margin: 0; font-size: 28px;">⛺ CampDalisan</h1>
            <p style="color: #666; margin: 4px 0 0 0; font-size: 14px;">Gabaldon, Nueva Ecija</p>
        </div>
        
        <div style="text-align: center; margin-bottom: 24px; padding: 20px; background: #fff3cd; border-radius: 8px;">
            <h2 style="margin: 0; color: #856404;">⏳ Pending Review</h2>
        </div>

        <h3 style="color: #2D4A22; border-bottom: 2px solid #2D4A22; padding-bottom: 8px; margin-bottom: 16px;">Order Details</h3>
        
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 24px;">
            <tr>
                <td style="padding: 8px 0; color: #666; font-weight: 500;">Order ID</td>
                <td style="padding: 8px 0; text-align: right; font-family: monospace;">${orderId}</td>
            </tr>
            <tr>
                <td style="padding: 8px 0; color: #666; font-weight: 500;">Customer</td>
                <td style="padding: 8px 0; text-align: right;">${cleanCustomer.firstName} ${cleanCustomer.lastName}</td>
            </tr>
            <tr>
                <td style="padding: 8px 0; color: #666; font-weight: 500;">Email</td>
                <td style="padding: 8px 0; text-align: right;">${order.email}</td>
            </tr>
            <tr>
                <td style="padding: 8px 0; color: #666; font-weight: 500;">Phone</td>
                <td style="padding: 8px 0; text-align: right;">${cleanCustomer.phone || '-'}</td>
            </tr>
            <tr>
                <td style="padding: 8px 0; color: #666; font-weight: 500;">Address</td>
                <td style="padding: 8px 0; text-align: right;">${cleanCustomer.address || '-'}</td>
            </tr>
        </table>

        <h3 style="color: #2D4A22; border-bottom: 2px solid #2D4A22; padding-bottom: 8px; margin-bottom: 16px;">Items</h3>
        
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 24px;">
            <thead>
                <tr style="border-bottom: 2px solid #2D4A22;">
                    <th style="text-align: left; padding: 8px 0; color: #666; font-weight: 500;">Product</th>
                    <th style="text-align: center; padding: 8px 0; color: #666; font-weight: 500;">Qty</th>
                    <th style="text-align: right; padding: 8px 0; color: #666; font-weight: 500;">Price</th>
                </tr>
            </thead>
            <tbody>
                ${itemsHtml}
            </tbody>
        </table>

        <table style="width: 100%; border-collapse: collapse; margin-bottom: 24px;">
            <tr>
                <td style="padding: 8px 0; color: #666; font-weight: 500;">Subtotal</td>
                <td style="padding: 8px 0; text-align: right;">₱${subtotal.toLocaleString()}</td>
            </tr>
            <tr>
                <td style="padding: 8px 0; color: #666; font-weight: 500;">Shipping</td>
                <td style="padding: 8px 0; text-align: right;">₱${shipping.toLocaleString()}</td>
            </tr>
            <tr>
                <td style="padding: 8px 0; font-weight: 700; color: #2D4A22;">Total</td>
                <td style="padding: 8px 0; text-align: right; font-weight: 700; color: #2D4A22;">₱${total.toLocaleString()}</td>
            </tr>
        </table>

        ${cleanCustomer.notes ? `
        <div style="background: #f8f9fa; padding: 16px; border-radius: 8px; margin-bottom: 24px;">
            <strong style="color: #666;">Notes:</strong>
            <p style="margin: 8px 0 0 0;">${cleanCustomer.notes}</p>
        </div>
        ` : ''}

        <div style="text-align: center; padding: 20px; background: #2D4A22; border-radius: 8px; color: #fff;">
            <h3 style="margin: 0 0 8px 0;">Thank You for Your Order!</h3>
            <p style="margin: 0; font-size: 14px; opacity: 0.9;">We'll contact you once your order is processed.</p>
        </div>

        <div style="text-align: center; margin-top: 24px; color: #999; font-size: 12px;">
            <p>Questions? Contact us at campdalisan@gmail.com</p>
            <p>© 2026 CampDalisan. All rights reserved.</p>
        </div>
    </div>
</body>
</html>
        `;

        const mailOptions = {
            from: process.env.EMAIL_USER || 'campdalisan@gmail.com',
            to: order.email,
            subject: emailSubject,
            html: emailHtml
        };

        console.log('📧 Sending order confirmation to:', email);

        try {
            await emailTransporter.sendMail(mailOptions);
            console.log('✅ Order confirmation email sent successfully');
        } catch (emailErr) {
            console.error('📧 Email send failed:', emailErr.message);
        }

        res.json({ success: true, order: { ...order, publicToken } });
    } catch (err) {
        console.error('Checkout error:', err);
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/public/orders/:id', async (req, res) => {
    try {
        let order = null;
        if (typeof req.query.token === 'string' && req.query.token) {
            order = await OrderDB.getByPublicToken(req.params.id, req.query.token);
        }
        if (!order && req.session.lastOrderAccess?.id === req.params.id) {
            order = await OrderDB.getByPublicToken(req.params.id, req.session.lastOrderAccess.token);
        }
        if (!order && req.isAuthenticated() && req.user.type === 'admin') {
            order = await OrderDB.getById(req.params.id);
        } else if (!order && req.isAuthenticated() && req.user.type === 'user') {
            const candidate = await OrderDB.getById(req.params.id);
            if (candidate?.userId === req.user.id) order = candidate;
        }
        if (!order) {
            return res.status(404).json({ error: 'Order not found' });
        }
        delete order.publicToken;
        res.json({ order });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 404 fallback
app.use((req, res) => {
    if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'API endpoint not found' });
    res.status(404).send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page Not Found — CampDalisan</title></head><body style="font-family:sans-serif;text-align:center;padding:4rem"><h1>Page Not Found</h1><p>The requested CampDalisan page does not exist.</p><p><a href="/">Return to home</a></p></body></html>`);
});

app.use((err, req, res, next) => {
    console.error(err);
    if (res.headersSent) return next(err);
    res.status(500).json({ error: 'Internal server error' });
});

async function startServer() {
    await initApp();

    const server = await new Promise((resolve, reject) => {
        const candidate = app.listen(PORT);
        candidate.once('listening', () => resolve(candidate));
        candidate.once('error', reject);
    });
    console.log(`
 🏕️  CampDalisan PWA Server running
 📍 http://localhost:${PORT}
 🔧 Admin: http://localhost:${PORT}/admin
 👤 User: http://localhost:${PORT}/user/register
 🚀 Press Ctrl+C to stop
  `);
    return server;
}

if (require.main === module) {
    startServer().catch(err => {
        if (err.code === 'EADDRINUSE') {
            console.error(`Cannot start CampDalisan: port ${PORT} is already in use. Stop the other server or set a different PORT in .env.`);
        } else {
            console.error('Server failed to start:', err.message);
        }
        process.exitCode = 1;
    });
}

module.exports = { app, initApp, startServer };
