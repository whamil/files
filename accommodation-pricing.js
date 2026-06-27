const DAY_MS = 24 * 60 * 60 * 1000;

const ACCOMMODATION_RATES = Object.freeze({
    tent_overnight: { name: 'Tent Fetching', minGuests: 1, maxGuests: 15 },
    overnight: { name: 'Couple Guests Exclusive — Solo Camp', minGuests: 2, maxGuests: 2 },
    cabin: { name: 'Solo Group', minGuests: 3, maxGuests: 10 }
});

function calculateAccommodationPrice({ stayType, checkIn, checkOut, guests }) {
    const rule = ACCOMMODATION_RATES[stayType];
    if (!rule) throw new Error('Invalid stay type');

    const guestCount = Number.parseInt(guests, 10);
    if (!Number.isInteger(guestCount) || guestCount < rule.minGuests || guestCount > rule.maxGuests) {
        const expected = rule.minGuests === rule.maxGuests
            ? `${rule.minGuests} guests`
            : `${rule.minGuests}-${rule.maxGuests} guests`;
        throw new Error(`${rule.name} requires ${expected}`);
    }

    const checkInDate = new Date(`${checkIn}T00:00:00Z`);
    const checkOutDate = new Date(`${checkOut}T00:00:00Z`);
    const nights = Math.round((checkOutDate - checkInDate) / DAY_MS);
    if (!Number.isInteger(nights) || nights < 1) throw new Error('Check-out must be after check-in');

    let nightlyRate;
    let pricingLabel;
    if (stayType === 'tent_overnight') {
        nightlyRate = 0;
        pricingLabel = 'FREE';
    } else if (stayType === 'overnight') {
        nightlyRate = 2000;
        pricingLabel = `₱2,000 × ${nights} night${nights === 1 ? '' : 's'}`;
    } else {
        nightlyRate = guestCount <= 5 ? 3000 : 5000;
        pricingLabel = `₱${nightlyRate.toLocaleString('en-US')} × ${nights} night${nights === 1 ? '' : 's'}`;
    }

    return { nights, nightlyRate, totalPrice: nightlyRate * nights, pricingLabel };
}

module.exports = { ACCOMMODATION_RATES, calculateAccommodationPrice };
