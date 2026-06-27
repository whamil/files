// Booking Form Handler
document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('bookingForm');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        if (document.getElementById('stayType')?.value === 'tent_overnight') {
            document.getElementById('bookingClose')?.click();
            return;
        }
        
        const submitBtn = document.getElementById('submitBooking');
        const submitLabel = document.getElementById('submitBookingLabel');
        const originalBtnText = submitLabel?.textContent;
        
        // Validate form
        if (!validateForm()) return;
        
        // Show loading state
        if (submitBtn) {
            submitBtn.disabled = true;
            if (submitLabel) submitLabel.textContent = 'Submitting...';
        }

        try {
            // Get price calculation
            const totalEl = document.getElementById('priceTotal');
            const totalPrice = totalEl?.textContent || '—';

            // Collect form data
            const formData = {
                stayType: document.getElementById('stayType').value,
                guestName: document.getElementById('guestName').value,
                guestEmail: document.getElementById('guestEmail').value,
                guestPhone: document.getElementById('guestPhone').value,
                checkIn: document.getElementById('checkIn').value,
                checkOut: document.getElementById('checkOut').value,
                guests: parseInt(document.getElementById('guestCount')?.textContent || 1),
                vehicles: parseInt(document.getElementById('vehicleCount')?.value || 0),
                notes: document.getElementById('notes')?.value || '',
                totalPrice: totalPrice
            };

            // Validate that price was calculated
            if (totalPrice === '—' || (!totalPrice.startsWith('₱') && totalPrice !== 'FREE')) {
                alert('Please select a stay type and ensure guest count is set before submitting.');
                return;
            }

            // Check if user is logged in
            const userRes = await fetch('/api/user');
            let userId = null;
            
            if (userRes.ok) {
                const user = await userRes.json();
                userId = user.id;
            }

            // Create booking ID - let server generate to ensure uniqueness
            const bookingId = null; // Server will generate

            // Prepare booking data
            const booking = {
                id: bookingId,
                name: formData.guestName,
                email: formData.guestEmail,
                phone: formData.guestPhone,
                stayType: formData.stayType,
                checkIn: formData.checkIn,
                checkOut: formData.checkOut,
                guests: formData.guests,
                vehicles: formData.vehicles,
                totalPrice: formData.totalPrice,
                status: 'pending',
                notes: formData.notes
            };

            // If user is logged in, link to user
            if (userId) {
                booking.userId = userId;
            }

            // Save to database directly (bypass auth for public bookings)
            const saveRes = await fetch('/api/public/booking', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(booking)
            });

            if (saveRes.ok) {
                const result = await saveRes.json();
                
                // Show success
                showBookingSuccess(result.booking || booking);
                
                // Reset form
                form.reset();
            } else {
                const error = await saveRes.json().catch(() => ({ error: 'Unknown error' }));
                throw new Error(error.error || 'Failed to submit booking');
            }
        } catch (err) {
            console.error('Booking error:', err);
            alert('Failed to submit booking. Please try again.\n\n' + err.message);
        } finally {
            if (submitBtn) {
                submitBtn.disabled = false;
                if (submitLabel) submitLabel.textContent = originalBtnText || 'Confirm Reservation';
            }
        }
    });
});

function validateForm() {
    let isValid = true;
    
    // Stay Type
    const stayType = document.getElementById('stayType');
    const stayTypeErr = document.getElementById('stayTypeErr');
    if (!stayType?.value) {
        stayTypeErr?.classList.remove('hidden');
        isValid = false;
    } else {
        stayTypeErr?.classList.add('hidden');
    }
    
    // Guest Name
    const guestName = document.getElementById('guestName');
    const guestNameErr = document.getElementById('guestNameErr');
    if (!guestName?.value?.trim()) {
        guestNameErr?.classList.remove('hidden');
        isValid = false;
    } else {
        guestNameErr?.classList.add('hidden');
    }
    
    // Guest Email
    const guestEmail = document.getElementById('guestEmail');
    const guestEmailErr = document.getElementById('guestEmailErr');
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!guestEmail?.value || !emailRegex.test(guestEmail.value)) {
        guestEmailErr?.classList.remove('hidden');
        isValid = false;
    } else {
        guestEmailErr?.classList.add('hidden');
    }
    
    // Guest Phone
    const guestPhone = document.getElementById('guestPhone');
    const guestPhoneErr = document.getElementById('guestPhoneErr');
    if (!guestPhone?.value?.trim()) {
        guestPhoneErr?.classList.remove('hidden');
        isValid = false;
    } else {
        guestPhoneErr?.classList.add('hidden');
    }
    
    // Check In
    const checkIn = document.getElementById('checkIn');
    const checkInErr = document.getElementById('checkInErr');
    if (!checkIn?.value) {
        checkInErr?.classList.remove('hidden');
        isValid = false;
    } else {
        checkInErr?.classList.add('hidden');
    }

    const checkOut = document.getElementById('checkOut');
    if (!checkOut?.value || checkOut.value <= checkIn.value) {
        alert('Check-out must be after check-in');
        isValid = false;
    }
    
    // Guests - check textContent since it's a span, not input
    const guestCount = document.getElementById('guestCount');
    const guestNum = parseInt(guestCount?.textContent || guestCount?.innerText || 1);
    if (!guestNum || guestNum < 1) {
        alert('Please select number of guests');
        isValid = false;
    }
    
    return isValid;
}

function showBookingSuccess(booking) {
    // Close booking sheet
    const sheet = document.getElementById('bookingSheet');
    const overlay = document.getElementById('bookingOverlay');
    
    if (sheet) sheet.classList.remove('open');
    if (overlay) overlay.classList.remove('open');
    document.body.style.overflow = '';
    
    // Get total price before anything changes
    const totalEl = document.getElementById('priceTotal');
    const totalPrice = totalEl?.textContent || '—';
    window._lastTotalPrice = totalPrice;
    
    // Show confirmation modal
    const modal = document.getElementById('confirmModal');
    const modalOverlay = document.getElementById('confirmOverlay');
    
    if (modal && modalOverlay) {
        // Populate modal with booking details
        document.getElementById('confirmBookingId').textContent = booking.id;
        document.getElementById('confirmName').textContent = booking.name;
        document.getElementById('confirmEmail').textContent = booking.email;
        document.getElementById('confirmPhone').textContent = booking.phone;
        document.getElementById('confirmStayType').textContent = getStayTypeLabel(booking.stayType);
        document.getElementById('confirmCheckIn').textContent = formatDate(booking.checkIn);
        document.getElementById('confirmCheckOut').textContent = booking.checkOut ? formatDate(booking.checkOut) : 'Day use';
        document.getElementById('confirmGuests').textContent = booking.guests + (booking.vehicles ? ` (${booking.vehicles} vehicle${booking.vehicles > 1 ? 's' : ''})` : '');
        
        // Use stored total price (from before form reset)
        document.getElementById('confirmTotal').textContent = Number.isFinite(Number(booking.totalPrice))
            ? (Number(booking.totalPrice) === 0 ? 'FREE' : `₱${Number(booking.totalPrice).toLocaleString()}`)
            : (window._lastTotalPrice || totalPrice);
        
        // Show modal
        modal.classList.add('open');
        modalOverlay.classList.add('open');
    }
}

function getStayTypeLabel(type) {
    const labels = {
        'tent_overnight': 'Tent Fetching',
        'overnight': 'Couple Guests Exclusive — Solo Camp',
        'cabin': 'Solo Group'
    };
    return labels[type] || type;
}

function formatDate(dateStr) {
    if (!dateStr) return '-';
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function closeConfirmModal() {
    const modal = document.getElementById('confirmModal');
    const modalOverlay = document.getElementById('confirmOverlay');
    
    if (modal) modal.classList.remove('open');
    if (modalOverlay) modalOverlay.classList.remove('open');
}
