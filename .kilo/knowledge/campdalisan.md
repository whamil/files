# CampDalisan Knowledge Base

## About CampDalisan
CampDalisan is a camping resort located in Gabaldon, Nueva Ecija, Philippines. The resort offers various accommodation options and camping experiences in a nature-rich environment.

## Stay Types & Pricing
- **Tent Pitching (tent_overnight)**: Outdoor tent camping
- **Bedroom Cottage (overnight)**: Private cottage accommodations
- **Solo Group Cabin (cabin)**: Group cabin for solo travelers or small groups
- **Day Use (day)**: Day-only access to resort facilities

## Booking System
- Booking ID format: `CD-XXXXXXXX` (e.g., CD-XXXXXX)
- Status flow: `pending` → `confirmed` → `completed` (or `cancelled`)
- Guest count required for all bookings
- Optional vehicle count for guests with vehicles

## Admin Features
- **Dashboard**: Overview of all bookings with stats
- **Bookings Management**: View, confirm, complete, cancel, delete bookings
- **Calendar View**: Clickable dates to create new bookings
- **Email Sending**: Manual send confirmation email to guests
- **Analytics**: Booking statistics and trends
- **Settings**: Resort configuration (name, contact, max guests, etc.)

## Email Configuration
- SMTP Host: smtp.gmail.com
- Port: 587
- Requires Gmail App Password (not regular password)
- Env variables: EMAIL_USER, EMAIL_PASSWORD

## Key Files
- `server.js`: Express backend with all API routes
- `db.js`: SQLite database operations
- `index.html`: Main landing page with booking form
- `admin.html`: Admin dashboard
- `js/booking.js`: Frontend booking logic
- `js/admin.js`: Admin dashboard logic
- `css/main.css`: Main styles
- `css/admin.css`: Admin styles

## API Endpoints
- `POST /api/public/booking`: Create public booking
- `GET /api/admin/bookings`: Get all bookings (admin)
- `PUT /api/admin/bookings/:id`: Update booking status
- `POST /api/admin/bookings/:id/send-email`: Send confirmation email
- `DELETE /api/admin/bookings/:id`: Delete booking

## User Authentication
- Google OAuth for admin login
- Local email/password for regular users
- Session-based authentication

## Development
- Port: 3000
- DEV_MODE=true allows admin bypass
- SQLite database: `campdalisan.db`
- Environment config: `.env` file