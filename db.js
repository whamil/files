const initSqlJs = require('sql.js');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');

const DB_PATH = process.env.DB_PATH
    ? path.resolve(process.env.DB_PATH)
    : path.join(__dirname, 'campdalisan.db');

let db = null;
let dbReady = false;

async function initDB() {
    const SQL = await initSqlJs();
    
    let fileBuffer = null;
    if (fs.existsSync(DB_PATH)) {
        fileBuffer = fs.readFileSync(DB_PATH);
    }
    
    db = new SQL.Database(fileBuffer);
    
    db.run(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        firstName TEXT NOT NULL,
        lastName TEXT NOT NULL,
        phone TEXT,
        emailVerified INTEGER DEFAULT 0,
        verificationToken TEXT,
        verificationExpires INTEGER,
        resetToken TEXT,
        resetExpires INTEGER,
        createdAt TEXT DEFAULT CURRENT_TIMESTAMP,
        updatedAt TEXT DEFAULT CURRENT_TIMESTAMP
    )`);

    const userColumnsToAdd = [
        ['emailVerified', 'INTEGER DEFAULT 0'],
        ['verificationToken', 'TEXT'],
        ['verificationExpires', 'INTEGER'],
        ['resetToken', 'TEXT'],
        ['resetExpires', 'INTEGER'],
        ['updatedAt', 'TEXT']
    ];
    const existingUserColumns = new Set(
        resultToArray(db.exec('PRAGMA table_info(users)')).map(column => column.name)
    );
    userColumnsToAdd.forEach(([column, type]) => {
        if (!existingUserColumns.has(column)) {
            db.run(`ALTER TABLE users ADD COLUMN ${column} ${type}`);
            console.log(`Added column ${column} to users table`);
        }
    });
    db.run('CREATE INDEX IF NOT EXISTS idx_users_verification_token ON users (verificationToken)');
    
    db.run(`CREATE TABLE IF NOT EXISTS admins (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        password TEXT,
        displayName TEXT,
        photo TEXT,
        type TEXT DEFAULT 'admin',
        createdAt TEXT DEFAULT CURRENT_TIMESTAMP
    )`);
    
    db.run(`CREATE TABLE IF NOT EXISTS admin_reset_tokens (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL,
        token TEXT UNIQUE NOT NULL,
        expiresAt TEXT NOT NULL,
        createdAt TEXT DEFAULT CURRENT_TIMESTAMP
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT,
        updatedAt TEXT DEFAULT CURRENT_TIMESTAMP
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS sessions (
        sid TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        expiresAt INTEGER NOT NULL
    )`);
    db.run('DELETE FROM sessions WHERE expiresAt <= ?', [Date.now()]);
    
    db.run(`CREATE TABLE IF NOT EXISTS bookings (
        id TEXT PRIMARY KEY,
        userId INTEGER,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        phone TEXT NOT NULL,
        stayType TEXT NOT NULL,
        checkIn TEXT NOT NULL,
        checkOut TEXT,
        guests INTEGER NOT NULL,
        vehicles INTEGER,
        status TEXT DEFAULT 'pending',
        notes TEXT,
        nights INTEGER,
        nightlyRate INTEGER,
        totalPrice INTEGER,
        pricingLabel TEXT,
        createdAt TEXT DEFAULT CURRENT_TIMESTAMP,
        updatedAt TEXT DEFAULT CURRENT_TIMESTAMP
    )`);

    const bookingColumnsToAdd = [
        ['nights', 'INTEGER'], ['nightlyRate', 'INTEGER'],
        ['totalPrice', 'INTEGER'], ['pricingLabel', 'TEXT']
    ];
    const existingBookingColumns = new Set(
        resultToArray(db.exec('PRAGMA table_info(bookings)')).map(column => column.name)
    );
    bookingColumnsToAdd.forEach(([column, type]) => {
        if (!existingBookingColumns.has(column)) {
            db.run(`ALTER TABLE bookings ADD COLUMN ${column} ${type}`);
            console.log(`Added column ${column} to bookings table`);
        }
    });
    
    db.run(`CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        userId INTEGER,
        email TEXT NOT NULL,
        firstName TEXT,
        lastName TEXT,
        phone TEXT,
        address TEXT,
        notes TEXT,
        items TEXT NOT NULL,
        subtotal REAL NOT NULL,
        shipping REAL DEFAULT 0,
        total REAL NOT NULL,
        status TEXT DEFAULT 'pending',
        publicToken TEXT,
        paymentMethod TEXT,
        createdAt TEXT DEFAULT CURRENT_TIMESTAMP,
        updatedAt TEXT DEFAULT CURRENT_TIMESTAMP
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        price INTEGER NOT NULL CHECK(price >= 0),
        image TEXT,
        description TEXT,
        badge TEXT,
        badgeColor TEXT,
        originalPrice INTEGER,
        stock INTEGER NOT NULL DEFAULT 0 CHECK(stock >= 0),
        active INTEGER NOT NULL DEFAULT 1,
        createdAt TEXT DEFAULT CURRENT_TIMESTAMP,
        updatedAt TEXT DEFAULT CURRENT_TIMESTAMP
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS user_carts (
        userId INTEGER NOT NULL,
        productId INTEGER NOT NULL,
        quantity INTEGER NOT NULL CHECK(quantity > 0),
        updatedAt TEXT DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (userId, productId)
    )`);

    const productCount = db.exec('SELECT COUNT(*) FROM products')[0]?.values[0]?.[0] || 0;
    if (productCount === 0) {
        const seedProducts = [
            [1, 'CampDalisan T-Shirt', 'apparel', 650, '/img/shop/tshirt.jpg', 'Premium cotton t-shirt with CampDalisan logo', 'New', 'var(--clay)', null, 50, 1],
            [2, 'CampDalisan Hoodie', 'apparel', 1200, '/img/shop/hoodie.jpg', 'Warm fleece hoodie for cold mountain nights', 'Best Seller', 'var(--gold)', null, 30, 1],
            [3, '2-Person Camping Tent', 'gear', 2500, '/img/shop/tent.jpg', 'Waterproof 2-person tent with rain fly', null, null, null, 15, 1],
            [4, 'Camping Hammock', 'gear', 890, '/img/shop/hammock.jpg', 'Durable nylon hammock with mosquito net', null, null, null, 25, 1],
            [5, 'CampDalisan Cap', 'apparel', 450, '/img/shop/cap.jpg', 'Adjustable baseball cap with embroidered logo', null, null, null, 40, 1],
            [6, 'Portable Stove', 'gear', 1500, '/img/shop/stove.jpg', 'Compact butane stove for outdoor cooking', null, null, null, 20, 1],
            [7, 'CampDalisan Tote Bag', 'merch', 350, '/img/shop/totebag.jpg', 'Canvas tote bag perfect for trips', null, null, null, 60, 1],
            [8, 'Waterproof Dry Bag', 'gear', 780, '/img/shop/drybag.jpg', '20L dry bag to keep belongings dry', null, null, null, 35, 1],
            [9, 'CampDalisan Sticker Pack', 'merch', 150, '/img/shop/stickers.jpg', 'Set of 5 vinyl stickers', 'Sale', 'var(--coral)', 200, 100, 1],
            [10, 'LED Headlamp', 'gear', 450, '/img/shop/headlamp.jpg', 'Rechargeable LED headlamp with 3 light modes', null, null, null, 45, 1],
            [11, 'CampDalisan Jersey', 'apparel', 550, '/img/shop/jersey.jpg', 'Breathable sports jersey for active adventures', null, null, null, 0, 0],
            [12, 'Insulated Thermos', 'gear', 680, '/img/shop/thermos.jpg', '1L vacuum insulated thermos', null, null, null, 28, 1]
        ];
        const statement = db.prepare(`INSERT INTO products
            (id, name, category, price, image, description, badge, badgeColor, originalPrice, stock, active)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
        seedProducts.forEach(product => statement.run(product));
        statement.free();
    }
    
    // Explicit migrations for databases created by older app versions.
    const columnsToAdd = ['firstName', 'lastName', 'phone', 'address', 'notes', 'publicToken', 'paymentMethod'];
    const existingOrderColumns = new Set(
        resultToArray(db.exec('PRAGMA table_info(orders)')).map(column => column.name)
    );
    columnsToAdd.forEach(col => {
        if (!existingOrderColumns.has(col)) {
            db.run(`ALTER TABLE orders ADD COLUMN ${col} TEXT`);
            console.log(`Added column ${col} to orders table`);
        }
    });
    
    db.run(`CREATE TABLE IF NOT EXISTS tokens (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        userId INTEGER NOT NULL,
        token TEXT UNIQUE NOT NULL,
        type TEXT NOT NULL,
        expiresAt TEXT NOT NULL
    )`);
    
    saveDB();
    dbReady = true;
    console.log('Database initialized at', DB_PATH);
    return db;
}

function saveDB() {
    if (db) {
        const data = db.export();
        const buffer = Buffer.from(data);
        fs.writeFileSync(DB_PATH, buffer);
    }
}

function ensureDB() {
    if (!dbReady) {
        throw new Error('Database not initialized. Call initDB() first.');
    }
    return db;
}

function rowToObject(columns, values) {
    if (!values || !values.length) return null;
    return Object.fromEntries(columns.map((c, i) => [c, values[i]]));
}

function resultToArray(result) {
    if (!result || !result.length || !result[0].values || !result[0].values.length) return [];
    const cols = result[0].columns;
    return result[0].values.map(row => rowToObject(cols, row));
}

function nonEmptyRow(row) {
    return row && Object.keys(row).length > 0 ? row : null;
}

const UserDB = {
    create: (email, password, firstName, lastName, phone) => {
        const database = ensureDB();
        const hashedPassword = bcrypt.hashSync(password, 10);
        database.run(
            `INSERT INTO users (email, password, firstName, lastName, phone) VALUES (?, ?, ?, ?, ?)`,
            [email, hashedPassword, firstName, lastName, phone || null]
        );
        const result = database.exec("SELECT last_insert_rowid()");
        const id = result[0]?.values[0]?.[0];
        saveDB();
        return id;
    },

    getByEmail: (email) => {
        const database = ensureDB();
        const stmt = database.prepare('SELECT * FROM users WHERE email = ?');
        stmt.bind([email]);
        if (!stmt.step()) return null;
        const result = stmt.getAsObject();
        return nonEmptyRow(result);
    },

    getById: (id) => {
        const database = ensureDB();
        const stmt = database.prepare('SELECT * FROM users WHERE id = ?');
        stmt.bind([id]);
        if (!stmt.step()) return null;
        const result = stmt.getAsObject();
        return nonEmptyRow(result);
    },

    updateProfile: (userId, firstName, lastName, phone) => {
        const database = ensureDB();
        database.run(
            `UPDATE users SET firstName = ?, lastName = ?, phone = ?, updatedAt = datetime('now') WHERE id = ?`,
            [firstName, lastName, phone, userId]
        );
        saveDB();
        return true;
    },

    updatePassword: (userId, newPassword) => {
        const database = ensureDB();
        const hashedPassword = bcrypt.hashSync(newPassword, 10);
        database.run(
            `UPDATE users SET password = ?, updatedAt = datetime('now') WHERE id = ?`,
            [hashedPassword, userId]
        );
        saveDB();
        return true;
    },

    saveResetToken: (userId, tokenHash, expiresAt) => {
        const database = ensureDB();
        database.run(
            `UPDATE users SET resetToken = ?, resetExpires = ?, updatedAt = datetime('now') WHERE id = ?`,
            [tokenHash, expiresAt, userId]
        );
        saveDB();
    },

    resetPasswordByToken: (rawToken, newPassword) => {
        const database = ensureDB();
        const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
        const stmt = database.prepare(`SELECT id FROM users
            WHERE resetToken = ? AND resetExpires > strftime('%s', 'now')`);
        stmt.bind([tokenHash]);
        if (!stmt.step()) {
            stmt.free();
            return false;
        }
        const userId = stmt.getAsObject().id;
        stmt.free();
        const hashedPassword = bcrypt.hashSync(newPassword, 10);
        database.run(`UPDATE users SET password = ?, resetToken = NULL, resetExpires = NULL,
            updatedAt = datetime('now') WHERE id = ?`, [hashedPassword, userId]);
        saveDB();
        return true;
    },

    verifyEmail: (userId) => {
        const database = ensureDB();
        database.run(
            `UPDATE users SET emailVerified = 1, verificationToken = NULL, verificationExpires = NULL,
                updatedAt = datetime('now') WHERE id = ?`,
            [userId]
        );
        saveDB();
        return true;
    },

    saveVerificationToken: (userId, token, expiresAt) => {
        const database = ensureDB();
        database.run(
            `UPDATE users SET verificationToken = ?, verificationExpires = ? WHERE id = ?`,
            [token, expiresAt, userId]
        );
        saveDB();
        return true;
    },

    verifyEmailByToken: (token) => {
        const database = ensureDB();
        const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
        const stmt = database.prepare(`SELECT * FROM users
            WHERE verificationToken = ?
              AND emailVerified = 0
              AND verificationExpires > strftime('%s', 'now')`);
        stmt.bind([tokenHash]);
        if (!stmt.step()) return null;
        const result = stmt.getAsObject();
        const user = nonEmptyRow(result);
        if (user) {
            database.run(
                `UPDATE users SET emailVerified = 1, verificationToken = NULL, verificationExpires = NULL,
                    updatedAt = datetime('now') WHERE id = ?`,
                [user.id]
            );
            saveDB();
        }
        return user;
    },

    linkHistoryByEmail: (userId, email) => {
        const database = ensureDB();
        database.run('BEGIN TRANSACTION');
        try {
            database.run(`UPDATE bookings SET userId = ?, updatedAt = datetime('now')
                WHERE userId IS NULL AND lower(email) = lower(?)`, [userId, email]);
            const bookingsLinked = database.getRowsModified();
            database.run(`UPDATE orders SET userId = ?, updatedAt = datetime('now')
                WHERE userId IS NULL AND lower(email) = lower(?)`, [userId, email]);
            const ordersLinked = database.getRowsModified();
            database.run('COMMIT');
            saveDB();
            return { bookingsLinked, ordersLinked };
        } catch (error) {
            database.run('ROLLBACK');
            throw error;
        }
    },

    getAll: () => {
        const database = ensureDB();
        const result = database.exec(`SELECT id, email, firstName, lastName, phone,
            emailVerified, createdAt, updatedAt FROM users ORDER BY createdAt DESC`);
        return resultToArray(result);
    },

    delete: (userId) => {
        const database = ensureDB();
        database.run('BEGIN TRANSACTION');
        try {
            // Keep historical records while disconnecting them from the removed login account.
            database.run('UPDATE bookings SET userId = NULL WHERE userId = ?', [userId]);
            database.run('UPDATE orders SET userId = NULL WHERE userId = ?', [userId]);
            database.run('DELETE FROM users WHERE id = ?', [userId]);
            const changed = database.getRowsModified() > 0;
            database.run('COMMIT');
            saveDB();
            return changed;
        } catch (error) {
            database.run('ROLLBACK');
            throw error;
        }
    }
};

const AdminDB = {
    create: (email, password) => {
        const database = ensureDB();
        const hashedPassword = bcrypt.hashSync(password, 10);
        const id = uuidv4();
        database.run(
            `INSERT INTO admins (id, email, password, type) VALUES (?, ?, ?, 'admin')`,
            [id, email, hashedPassword]
        );
        saveDB();
        return id;
    },

    getById: (id) => {
        const database = ensureDB();
        const stmt = database.prepare('SELECT * FROM admins WHERE id = ?');
        stmt.bind([id]);
        if (!stmt.step()) return null;
        const result = stmt.getAsObject();
        return nonEmptyRow(result);
    },

    getByEmail: (email) => {
        const database = ensureDB();
        const stmt = database.prepare('SELECT * FROM admins WHERE email = ?');
        stmt.bind([email]);
        if (!stmt.step()) return null;
        const result = stmt.getAsObject();
        return nonEmptyRow(result);
    },

    getAll: () => {
        const database = ensureDB();
        return resultToArray(database.exec(`SELECT id, email, displayName, type, createdAt
            FROM admins ORDER BY createdAt ASC`));
    },

    createFromUser: (user) => {
        const database = ensureDB();
        const id = uuidv4();
        database.run(
            `INSERT INTO admins (id, email, password, displayName, type) VALUES (?, ?, ?, ?, 'admin')`,
            [id, user.email, user.password, `${user.firstName} ${user.lastName}`.trim()]
        );
        saveDB();
        return id;
    },

    delete: (id) => {
        const database = ensureDB();
        database.run('DELETE FROM admins WHERE id = ?', [id]);
        const changed = database.getRowsModified() > 0;
        saveDB();
        return changed;
    },

    updatePassword: (email, password) => {
        const database = ensureDB();
        const hashedPassword = bcrypt.hashSync(password, 10);
        database.run('UPDATE admins SET password = ? WHERE email = ?', [hashedPassword, email]);
        saveDB();
        return true;
    },

    saveResetToken: (email, rawToken, expires) => {
        const database = ensureDB();
        const token = crypto.createHash('sha256').update(rawToken).digest('hex');
        database.run('DELETE FROM admin_reset_tokens WHERE email = ?', [email]);
        database.run(
            'INSERT INTO admin_reset_tokens (email, token, expiresAt) VALUES (?, ?, ?)',
            [email, token, expires.toISOString()]
        );
        saveDB();
        return true;
    },

    verifyResetToken: (rawToken) => {
        const database = ensureDB();
        const token = crypto.createHash('sha256').update(rawToken).digest('hex');
        const stmt = database.prepare('SELECT * FROM admin_reset_tokens WHERE token = ? AND julianday(expiresAt) > julianday("now")');
        stmt.bind([token]);
        if (!stmt.step()) return null;
        const result = stmt.getAsObject();
        return nonEmptyRow(result);
    },

    deleteResetToken: (rawToken) => {
        const database = ensureDB();
        const token = crypto.createHash('sha256').update(rawToken).digest('hex');
        database.run('DELETE FROM admin_reset_tokens WHERE token = ?', [token]);
        saveDB();
    },

    getAdminCount: () => {
        const database = ensureDB();
        const stmt = database.prepare('SELECT COUNT(*) as cnt FROM admins');
        stmt.bind([]);
        if (!stmt.step()) return 0;
        const result = stmt.getAsObject();
        return result.cnt || 0;
    }
};

const BookingDB = {
    create: (bookingData) => {
        const database = ensureDB();
        const { id, userId, name, email, phone, stayType, checkIn, checkOut, guests, vehicles, status, notes, nights, nightlyRate, totalPrice, pricingLabel } = bookingData;
        database.run(
            `INSERT INTO bookings (id, userId, name, email, phone, stayType, checkIn, checkOut, guests, vehicles, status, notes, nights, nightlyRate, totalPrice, pricingLabel) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [id, userId, name, email, phone, stayType, checkIn, checkOut, guests, vehicles, status, notes, nights, nightlyRate, totalPrice, pricingLabel]
        );
        saveDB();
        return id;
    },

    getById: (id) => {
        const database = ensureDB();
        const stmt = database.prepare('SELECT * FROM bookings WHERE id = ?');
        stmt.bind([id]);
        if (!stmt.step()) return null;
        const result = stmt.getAsObject();
        return nonEmptyRow(result);
    },

    getByUserId: (userId) => {
        const database = ensureDB();
        const stmt = database.prepare('SELECT * FROM bookings WHERE userId = ? ORDER BY createdAt DESC');
        stmt.bind([userId]);
        const results = [];
        while (stmt.step()) {
            results.push(stmt.getAsObject());
        }
        return results;
    },

    getAll: () => {
        const database = ensureDB();
        const result = database.exec('SELECT * FROM bookings ORDER BY createdAt DESC');
        return resultToArray(result);
    },

    updateStatus: (bookingId, status) => {
        const database = ensureDB();
        database.run(
            `UPDATE bookings SET status = ?, updatedAt = datetime('now') WHERE id = ?`,
            [status, bookingId]
        );
        const changed = database.getRowsModified() > 0;
        saveDB();
        return changed;
    },

    delete: (bookingId) => {
        const database = ensureDB();
        database.run(`DELETE FROM bookings WHERE id = ?`, [bookingId]);
        const changed = database.getRowsModified() > 0;
        saveDB();
        return changed;
    }
};

function normalizeProduct(row) {
    if (!row) return null;
    return {
        ...row,
        active: !!row.active,
        inStock: !!row.active && Number(row.stock) > 0
    };
}

const ProductDB = {
    getAll: (includeInactive = false) => {
        const database = ensureDB();
        const query = includeInactive
            ? 'SELECT * FROM products ORDER BY id'
            : 'SELECT * FROM products WHERE active = 1 ORDER BY id';
        return resultToArray(database.exec(query)).map(normalizeProduct);
    },

    getById: (id) => {
        const database = ensureDB();
        const stmt = database.prepare('SELECT * FROM products WHERE id = ?');
        stmt.bind([id]);
        if (!stmt.step()) return null;
        return normalizeProduct(stmt.getAsObject());
    },

    create: (product) => {
        const database = ensureDB();
        database.run(`INSERT INTO products
            (name, category, price, image, description, badge, badgeColor, originalPrice, stock, active)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [product.name, product.category, product.price, product.image, product.description,
            product.badge, product.badgeColor, product.originalPrice, product.stock, product.active ? 1 : 0]);
        const id = database.exec('SELECT last_insert_rowid()')[0]?.values[0]?.[0];
        saveDB();
        return ProductDB.getById(id);
    },

    update: (id, product) => {
        const database = ensureDB();
        database.run(`UPDATE products SET name = ?, category = ?, price = ?, image = ?, description = ?,
            badge = ?, badgeColor = ?, originalPrice = ?, stock = ?, active = ?, updatedAt = datetime('now')
            WHERE id = ?`,
        [product.name, product.category, product.price, product.image, product.description,
            product.badge, product.badgeColor, product.originalPrice, product.stock, product.active ? 1 : 0, id]);
        const changed = database.getRowsModified() > 0;
        saveDB();
        return changed ? ProductDB.getById(id) : null;
    },

    deactivate: (id) => {
        const database = ensureDB();
        database.run(`UPDATE products SET active = 0, updatedAt = datetime('now') WHERE id = ?`, [id]);
        const changed = database.getRowsModified() > 0;
        saveDB();
        return changed;
    },

    delete: (id) => {
        const database = ensureDB();
        database.run('DELETE FROM products WHERE id = ?', [id]);
        const changed = database.getRowsModified() > 0;
        saveDB();
        return changed;
    }
};

const CartDB = {
    getByUserId: (userId) => {
        const database = ensureDB();
        const stmt = database.prepare(`SELECT p.id AS productId, p.name, p.price, p.image,
            MIN(c.quantity, p.stock) AS qty
            FROM user_carts c JOIN products p ON p.id = c.productId
            WHERE c.userId = ? AND p.active = 1 AND p.stock > 0
            ORDER BY c.updatedAt`);
        stmt.bind([userId]);
        const items = [];
        while (stmt.step()) items.push(stmt.getAsObject());
        stmt.free();
        return items;
    },

    replace: (userId, requestedItems) => {
        const database = ensureDB();
        const quantities = new Map();
        for (const item of Array.isArray(requestedItems) ? requestedItems : []) {
            const productId = Number.parseInt(item.productId, 10);
            const quantity = Number.parseInt(item.qty, 10);
            if (Number.isInteger(productId) && Number.isInteger(quantity) && quantity > 0) {
                quantities.set(productId, (quantities.get(productId) || 0) + quantity);
            }
        }
        database.run('BEGIN TRANSACTION');
        try {
            database.run('DELETE FROM user_carts WHERE userId = ?', [userId]);
            for (const [productId, quantity] of quantities) {
                const product = ProductDB.getById(productId);
                if (!product?.active || product.stock < 1) continue;
                database.run('INSERT INTO user_carts (userId, productId, quantity) VALUES (?, ?, ?)',
                    [userId, productId, Math.min(quantity, product.stock)]);
            }
            database.run('COMMIT');
            saveDB();
            return CartDB.getByUserId(userId);
        } catch (error) {
            database.run('ROLLBACK');
            throw error;
        }
    },

    merge: (userId, incomingItems) => {
        const combined = new Map();
        for (const item of [...CartDB.getByUserId(userId), ...(Array.isArray(incomingItems) ? incomingItems : [])]) {
            const productId = Number.parseInt(item.productId, 10);
            const quantity = Number.parseInt(item.qty, 10);
            if (Number.isInteger(productId) && Number.isInteger(quantity) && quantity > 0) {
                combined.set(productId, (combined.get(productId) || 0) + quantity);
            }
        }
        return CartDB.replace(userId, [...combined].map(([productId, qty]) => ({ productId, qty })));
    },

    clear: (userId) => {
        const database = ensureDB();
        database.run('DELETE FROM user_carts WHERE userId = ?', [userId]);
        saveDB();
    }
};

const OrderDB = {
    create: (orderData) => {
        const database = ensureDB();
        const { id, userId, email, firstName, lastName, phone, address, notes, items, subtotal, shipping, total, status, publicToken } = orderData;
        database.run(
            `INSERT INTO orders (id, userId, email, firstName, lastName, phone, address, notes, items, subtotal, shipping, total, status, publicToken) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [id, userId, email, firstName || '', lastName || '', phone || '', address || '', notes || '', JSON.stringify(items), subtotal, shipping || 0, total, status || 'pending', publicToken || null]
        );
        saveDB();
        return id;
    },

    createWithStock: (orderData, requestedItems) => {
        const database = ensureDB();
        const requested = new Map();
        for (const item of requestedItems) {
            const productId = Number.parseInt(item.productId, 10);
            const quantity = Number.parseInt(item.qty, 10);
            if (!Number.isInteger(productId) || !Number.isInteger(quantity) || quantity < 1) {
                throw new Error('Cart contains an invalid item');
            }
            requested.set(productId, (requested.get(productId) || 0) + quantity);
        }

        database.run('BEGIN IMMEDIATE TRANSACTION');
        try {
            const items = [];
            for (const [productId, quantity] of requested) {
                const stmt = database.prepare('SELECT * FROM products WHERE id = ? AND active = 1');
                stmt.bind([productId]);
                if (!stmt.step()) throw new Error('A cart product is no longer available');
                const product = stmt.getAsObject();
                stmt.free();
                if (quantity > Number(product.stock)) throw new Error(`${product.name} only has ${product.stock} left in stock`);
                database.run(`UPDATE products SET stock = stock - ?, updatedAt = datetime('now')
                    WHERE id = ? AND active = 1 AND stock >= ?`, [quantity, productId, quantity]);
                if (database.getRowsModified() !== 1) throw new Error(`${product.name} stock changed; refresh your cart`);
                items.push({ productId, name: product.name, price: Number(product.price), image: product.image || '', qty: quantity });
            }

            const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);
            const shipping = subtotal >= 2000 ? 0 : 150;
            const total = subtotal + shipping;
            const order = { ...orderData, items, subtotal, shipping, total };
            database.run(`INSERT INTO orders
                (id, userId, email, firstName, lastName, phone, address, notes, items, subtotal, shipping, total, status, publicToken, paymentMethod)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [order.id, order.userId, order.email, order.firstName || '', order.lastName || '', order.phone || '',
                order.address || '', order.notes || '', JSON.stringify(items), subtotal, shipping, total,
                order.status || 'pending', order.publicToken || null, order.paymentMethod || 'cash_on_delivery']);
            database.run('COMMIT');
            saveDB();
            return order;
        } catch (error) {
            database.run('ROLLBACK');
            throw error;
        }
    },

    getById: (id) => {
        const database = ensureDB();
        const stmt = database.prepare('SELECT * FROM orders WHERE id = ?');
        stmt.bind([id]);
        if (!stmt.step()) return null;
        const order = nonEmptyRow(stmt.getAsObject());
        if (order) order.items = JSON.parse(order.items || '[]');
        return order;
    },

    getByPublicToken: (id, publicToken) => {
        const database = ensureDB();
        const stmt = database.prepare('SELECT * FROM orders WHERE id = ? AND publicToken = ?');
        stmt.bind([id, publicToken]);
        if (!stmt.step()) return null;
        const order = nonEmptyRow(stmt.getAsObject());
        if (order) order.items = JSON.parse(order.items || '[]');
        return order;
    },

    getByUserId: (userId) => {
        const database = ensureDB();
        const stmt = database.prepare('SELECT * FROM orders WHERE userId = ? ORDER BY createdAt DESC');
        stmt.bind([userId]);
        const results = [];
        while (stmt.step()) {
            const row = stmt.getAsObject();
            if (row && row.items) row.items = JSON.parse(row.items || '[]');
            results.push(row);
        }
        return results;
    },

    getAll: () => {
        const database = ensureDB();
        const result = database.exec('SELECT * FROM orders ORDER BY createdAt DESC');
        const arr = resultToArray(result);
        return arr.map(o => ({ ...o, items: JSON.parse(o.items || '[]') }));
    },

    updateStatus: (orderId, status) => {
        const database = ensureDB();
        database.run(
            `UPDATE orders SET status = ?, updatedAt = datetime('now') WHERE id = ?`,
            [status, orderId]
        );
        const changed = database.getRowsModified() > 0;
        saveDB();
        return changed;
    },

    delete: (orderId) => {
        const database = ensureDB();
        database.run(`DELETE FROM orders WHERE id = ?`, [orderId]);
        const changed = database.getRowsModified() > 0;
        saveDB();
        return changed;
    }
};

const SettingsDB = {
    get: (key) => {
        const database = ensureDB();
        const stmt = database.prepare('SELECT value FROM app_settings WHERE key = ?');
        stmt.bind([key]);
        return stmt.step() ? stmt.getAsObject().value : null;
    },
    set: (key, value) => {
        const database = ensureDB();
        database.run(
            `INSERT INTO app_settings (key, value, updatedAt) VALUES (?, ?, datetime('now'))
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = datetime('now')`,
            [key, String(value)]
        );
        saveDB();
    }
};

const SessionDB = {
    get: (sid) => {
        const database = ensureDB();
        const stmt = database.prepare('SELECT data FROM sessions WHERE sid = ? AND expiresAt > ?');
        stmt.bind([sid, Date.now()]);
        if (!stmt.step()) {
            stmt.free();
            return null;
        }
        const data = stmt.getAsObject().data;
        stmt.free();
        return JSON.parse(data);
    },
    set: (sid, data, expiresAt) => {
        const database = ensureDB();
        database.run(`INSERT INTO sessions (sid, data, expiresAt) VALUES (?, ?, ?)
            ON CONFLICT(sid) DO UPDATE SET data = excluded.data, expiresAt = excluded.expiresAt`,
        [sid, JSON.stringify(data), expiresAt]);
        saveDB();
    },
    destroy: (sid) => {
        const database = ensureDB();
        database.run('DELETE FROM sessions WHERE sid = ?', [sid]);
        saveDB();
    }
};

module.exports = { initDB, saveDB, UserDB, AdminDB, BookingDB, ProductDB, CartDB, OrderDB, SettingsDB, SessionDB };
