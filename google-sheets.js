const crypto = require('crypto');

const WORKBOOK_NAME = 'campdalisan_bookings';
const TAB_NAME = 'Bookings';
const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';

const base64url = value => Buffer.from(value).toString('base64url');

function credentials() {
    const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
    const privateKey = (process.env.GOOGLE_PRIVATE_KEY || '').replace(/\\n/g, '\n');
    if (!clientEmail || !privateKey) {
        throw new Error('Google Sheets credentials are not configured on the server');
    }
    return { clientEmail, privateKey };
}

async function accessToken() {
    const { clientEmail, privateKey } = credentials();
    const now = Math.floor(Date.now() / 1000);
    const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claim = base64url(JSON.stringify({
        iss: clientEmail,
        scope: SHEETS_SCOPE,
        aud: 'https://oauth2.googleapis.com/token',
        iat: now,
        exp: now + 3600
    }));
    const unsigned = `${header}.${claim}`;
    const signature = crypto.sign('RSA-SHA256', Buffer.from(unsigned), privateKey).toString('base64url');
    const response = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
            assertion: `${unsigned}.${signature}`
        })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error_description || 'Google authentication failed');
    return data.access_token;
}

async function googleRequest(url, options = {}) {
    const token = await accessToken();
    const response = await fetch(url, {
        ...options,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...options.headers }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error?.message || 'Google Sheets request failed');
    return data;
}

function spreadsheetIdFrom(value) {
    const input = String(value || '').trim();
    const match = input.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    const id = match ? match[1] : input;
    if (!/^[a-zA-Z0-9-_]{20,}$/.test(id)) throw new Error('Enter a valid Google spreadsheet URL or ID');
    return id;
}

async function inspectSpreadsheet(spreadsheetId) {
    const id = spreadsheetIdFrom(spreadsheetId);
    const fields = encodeURIComponent('properties.title,sheets.properties.title');
    const data = await googleRequest(`https://sheets.googleapis.com/v4/spreadsheets/${id}?fields=${fields}`);
    if (data.properties?.title !== WORKBOOK_NAME) {
        throw new Error(`Spreadsheet must be named ${WORKBOOK_NAME}`);
    }
    return { id, data };
}

const safeCell = value => {
    const text = value == null ? '' : String(value);
    return /^[=+\-@]/.test(text) ? `'${text}` : text;
};

async function syncBookings(spreadsheetId, bookings) {
    const { id, data } = await inspectSpreadsheet(spreadsheetId);
    const hasTab = data.sheets?.some(sheet => sheet.properties?.title === TAB_NAME);
    if (!hasTab) {
        await googleRequest(`https://sheets.googleapis.com/v4/spreadsheets/${id}:batchUpdate`, {
            method: 'POST', body: JSON.stringify({ requests: [{ addSheet: { properties: { title: TAB_NAME } } }] })
        });
    }
    const columns = ['Booking ID', 'Guest', 'Email', 'Phone', 'Stay Type', 'Check-in', 'Check-out', 'Guests', 'Vehicles', 'Status', 'Nights', 'Nightly Rate', 'Total Price', 'Pricing', 'Notes', 'Created At', 'Updated At'];
    const rows = bookings.map(b => [b.id, b.name, b.email, b.phone, b.stayType, b.checkIn, b.checkOut, b.guests, b.vehicles, b.status, b.nights, b.nightlyRate, b.totalPrice, b.pricingLabel, b.notes, b.createdAt, b.updatedAt].map(safeCell));
    const range = encodeURIComponent(`${TAB_NAME}!A:Q`);
    await googleRequest(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${range}:clear`, {
        method: 'POST', body: '{}'
    });
    await googleRequest(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${encodeURIComponent(`${TAB_NAME}!A1`)}?valueInputOption=RAW`, {
        method: 'PUT', body: JSON.stringify({ majorDimension: 'ROWS', values: [columns, ...rows] })
    });
    return { spreadsheetId: id, rowCount: rows.length, syncedAt: new Date().toISOString() };
}

module.exports = { WORKBOOK_NAME, spreadsheetIdFrom, inspectSpreadsheet, syncBookings };
