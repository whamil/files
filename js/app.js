/* ============================================
   CAMPDALISAN PWA — App Shell JavaScript
   ============================================ */

'use strict';

// ─── Toast System ────────────────────────────
const Toast = {
    container: null,

    init() {
        this.container = document.getElementById('toastContainer');
    },

    show(message, type = 'default', duration = 3500) {
        if (!this.container) return;

        const icons = {
            success: '✓',
            error: '✕',
            warning: '⚠',
            default: 'ℹ'
        };

        const toast = document.createElement('div');
        toast.className = `toast toast--${type}`;
        toast.setAttribute('role', 'alert');
        toast.innerHTML = `
      <span class="toast__icon" aria-hidden="true">${icons[type] || icons.default}</span>
      <span>${message}</span>
    `;

        this.container.appendChild(toast);
        requestAnimationFrame(() => {
            requestAnimationFrame(() => toast.classList.add('show'));
        });

        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => toast.remove(), 350);
        }, duration);
    }
};

// ─── Bottom Nav Active State ──────────────────
const BottomNav = {
    init() {
        const navItems = document.querySelectorAll('.nav-item[href]');
        if (!navItems.length) return;

        const updateActive = () => {
            const scrollY = window.scrollY;
            const sections = ['home', 'stays', 'amenities', 'gallery', 'location'];
            let current = 'home';

            for (const id of sections) {
                const el = document.getElementById(id);
                if (el && el.offsetTop - 120 <= scrollY) current = id;
            }

            navItems.forEach(item => {
                const href = item.getAttribute('href')?.replace('#', '');
                const isActive = href === current;
                item.classList.toggle('active', isActive);
                item.setAttribute('aria-current', isActive ? 'page' : 'false');
            });
        };

        window.addEventListener('scroll', updateActive, { passive: true });
        updateActive();
    }
};

// ─── Hero Particles ───────────────────────────
const Particles = {
    init() {
        const container = document.getElementById('heroParticles');
        if (!container) return;

        const count = window.innerWidth < 640 ? 8 : 14;

        for (let i = 0; i < count; i++) {
            const p = document.createElement('div');
            p.className = 'hero__particle';
            p.style.cssText = `
        left: ${Math.random() * 100}%;
        width: ${2 + Math.random() * 4}px;
        height: ${2 + Math.random() * 4}px;
        animation-duration: ${8 + Math.random() * 12}s;
        animation-delay: ${Math.random() * 10}s;
      `;
            container.appendChild(p);
        }
    }
};

// ─── Scroll Animations ────────────────────────
const ScrollReveal = {
    init() {
        if (!window.IntersectionObserver) return;

        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('animate-slide-up');
                    observer.unobserve(entry.target);
                }
            });
        }, { threshold: 0.1, rootMargin: '0px 0px -40px 0px' });

        document.querySelectorAll('.stay-card, .amenity-card, .testimonial-card, .location-card').forEach(el => {
            observer.observe(el);
        });
    }
};

// ─── Stay Card Interactions ───────────────────
const StayCards = {
    init() {
        // Wishlist toggle
        document.querySelectorAll('.stay-card__wishlist').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const isActive = btn.classList.toggle('active');
                btn.setAttribute('aria-pressed', isActive);
                const icon = btn.querySelector('svg');
                if (icon) icon.style.fill = isActive ? 'var(--clay)' : 'none';
                Toast.show(isActive ? 'Added to wishlist ♥' : 'Removed from wishlist', isActive ? 'success' : 'default');
            });
        });

        // Card click opens booking
        document.querySelectorAll('.stay-card').forEach(card => {
            card.addEventListener('click', () => {
                const stay = card.dataset.stay;
                BookingSheet.openWithStay(stay);
            });

            // Keyboard support
            card.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    card.click();
                }
            });
        });
    }
};

// ─── Book Buttons ─────────────────────────────
const BookingTriggers = {
    init() {
        const triggers = [
            'heroBookBtn', 'bookNavBtn', 'ctaBookBtn', 'viewAllStaysBtn'
        ];

        triggers.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.addEventListener('click', () => BookingSheet.open());
        });

        const exploreBtn = document.getElementById('heroExploreBtn');
        if (exploreBtn) {
            exploreBtn.addEventListener('click', () => {
                document.getElementById('stays')?.scrollIntoView({ behavior: 'smooth' });
            });
        }
    }
};

// ─── Booking Sheet ────────────────────────────
const BookingSheet = {
    isOpen: false,

    open() {
        const sheet = document.getElementById('bookingSheet');
        const overlay = document.getElementById('bookingOverlay');
        if (!sheet || !overlay) return;

        sheet.classList.add('open');
        overlay.classList.add('open');
        overlay.setAttribute('aria-hidden', 'false');
        sheet.setAttribute('aria-hidden', 'false');
        document.body.style.overflow = 'hidden';
        this.isOpen = true;

        // Focus first input
        setTimeout(() => {
            sheet.querySelector('select, input')?.focus();
        }, 400);
    },

    openWithStay(stayKey) {
        const map = {
            tent_overnight: 'tent_overnight',
            Overnight: 'overnight',
            overnight: 'overnight',
            cabin: 'cabin'
        };

        this.open();

        setTimeout(() => {
            const select = document.getElementById('stayType');
            const normalizedKey = map[stayKey] || stayKey.toLowerCase();
            if (select) {
                select.value = normalizedKey;
                select.dispatchEvent(new Event('change'));
            }
        }, 100);
    },

    close() {
        const sheet = document.getElementById('bookingSheet');
        const overlay = document.getElementById('bookingOverlay');
        if (!sheet || !overlay) return;

        sheet.classList.remove('open');
        overlay.classList.remove('open');
        overlay.setAttribute('aria-hidden', 'true');
        sheet.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = '';
        this.isOpen = false;
    },

    init() {
        const closeBtn = document.getElementById('bookingClose');
        const overlay = document.getElementById('bookingOverlay');
        const self = this;

        if (!closeBtn) return;

        closeBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            self.close();
        });

        if (overlay) {
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) {
                    e.preventDefault();
                    e.stopPropagation();
                    self.close();
                }
            });
        }

        // Swipe to close on mobile
        let startY = 0;
        const sheet = document.getElementById('bookingSheet');
        if (sheet) {
            sheet.addEventListener('touchstart', (e) => { startY = e.touches[0].clientY; }, { passive: true });
            sheet.addEventListener('touchmove', (e) => {
                const delta = e.touches[0].clientY - startY;
                if (delta > 80 && sheet.scrollTop === 0) self.close();
            }, { passive: true });
        }

        // Escape key
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && this.isOpen) self.close();
        });
    }
};

// ─── Partner Overlay Ad ───────────────────────
const PartnerAd = {
    show(configs) {
        const ad = document.getElementById('partnerAd');
        const link = document.getElementById('partnerAdLink');
        const logo = document.getElementById('partnerAdLogo');
        const name = document.getElementById('partnerAdName');
        const close = document.getElementById('partnerAdClose');
        const available = Array.isArray(configs) ? configs.filter(config => config?.logoUrl && config?.destinationUrl) : [];
        const config = available[Math.floor(Math.random() * available.length)];
        if (!ad || !link || !logo || !name || !config) return;

        logo.src = config.logoUrl;
        logo.alt = `${config.partnerName || 'Partner'} logo`;
        name.textContent = config.partnerName || 'Featured partner';
        link.href = config.destinationUrl;
        ad.hidden = false;
        const dismiss = () => {
            ad.classList.remove('partner-ad--visible');
            ad.setAttribute('aria-hidden', 'true');
            window.setTimeout(() => { ad.hidden = true; }, 450);
        };
        close.addEventListener('click', dismiss, { once: true });
        window.setTimeout(() => {
            ad.classList.add('partner-ad--visible');
            ad.setAttribute('aria-hidden', 'false');
        }, 1200);
        window.setTimeout(dismiss, 9000);
    }
};

// ─── Public Calendar View ───────────────────────
const PublicCalendar = {
    currentMonth: new Date(),
    confirmedDates: new Set(),

    init() {
        const btn = document.getElementById('viewCalendarBtn');
        const section = document.getElementById('calendar');
        const close = document.getElementById('calClose');
        const prev = document.getElementById('calPrevMonth');
        const next = document.getElementById('calNextMonth');

        if (!btn || !section) return;

        btn.addEventListener('click', (e) => {
            e.preventDefault();
            this.open();
        });

        if (close) close.addEventListener('click', () => this.close());

        if (prev) prev.addEventListener('click', () => {
            this.currentMonth.setMonth(this.currentMonth.getMonth() - 1);
            this.render();
        });

        if (next) next.addEventListener('click', () => {
            this.currentMonth.setMonth(this.currentMonth.getMonth() + 1);
            this.render();
        });
    },

    open() {
        const section = document.getElementById('calendar');
        if (!section) return;
        section.style.display = '';
        section.scrollIntoView({ behavior: 'smooth' });
        this.loadConfirmed();
        this.render();
    },

    close() {
        const section = document.getElementById('calendar');
        if (!section) return;
        section.style.display = 'none';
    },

    async loadConfirmed() {
        try {
            const res = await fetch('/api/public/bookings', { headers: { Accept: 'application/json' } });
            if (!res.ok) throw new Error('Unable to load bookings');
            const data = await res.json();
            const bookings = data.bookings || [];
            this.confirmedDates = new Set();
            bookings.forEach(b => {
                if (b.checkIn) this.confirmedDates.add(b.checkIn);
                if (b.checkOut) {
                    // Mark each night of the stay
                    const start = new Date(b.checkIn);
                    const end = new Date(b.checkOut);
                    let d = new Date(start);
                    while (d < end) {
                        this.confirmedDates.add(d.toISOString().split('T')[0]);
                        d.setDate(d.getDate() + 1);
                    }
                }
            });
        } catch (err) {
            console.error('Failed to load confirmed bookings:', err);
        }
    },

    render() {
        const section = document.getElementById('calendar');
        const label = document.getElementById('calendarMonthLabel');
        const days = document.getElementById('publicCalendarDays');
        const empty = document.getElementById('publicCalendarEmpty');
        if (!label || !days) return;

        const year = this.currentMonth.getFullYear();
        const month = this.currentMonth.getMonth();
        label.textContent = this.currentMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

        const firstDay = new Date(year, month, 1);
        const lastDay = new Date(year, month + 1, 0);
        const startDay = firstDay.getDay();
        const totalDays = lastDay.getDate();

        const today = new Date();
        let html = '';

        const prevMonthDays = new Date(year, month, 0).getDate();
        for (let i = startDay - 1; i >= 0; i--) {
            html += `<div class="calendar-day calendar-day--other-month"><span class="calendar-day__num">${prevMonthDays - i}</span></div>`;
        }

        let hasConfirmed = false;
        for (let day = 1; day <= totalDays; day++) {
            const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const isConfirmed = this.confirmedDates.has(dateStr);
            const isToday = today.getDate() === day && today.getMonth() === month && today.getFullYear() === year;
            if (isConfirmed) hasConfirmed = true;

            html += `
                <div class="calendar-day ${isConfirmed ? 'calendar-day--confirmed' : ''} ${isToday ? 'calendar-day--today' : ''}" data-date="${dateStr}">
                    <span class="calendar-day__num">${day}</span>
                    ${isConfirmed ? '<span class="calendar-day__dot" aria-label="Confirmed booking"></span>' : ''}
                </div>
            `;
        }

        const remaining = 42 - (startDay + totalDays);
        for (let i = 1; i <= remaining; i++) {
            html += `<div class="calendar-day calendar-day--other-month"><span class="calendar-day__num">${i}</span></div>`;
        }

        days.innerHTML = html;
        if (empty) empty.style.display = hasConfirmed ? 'none' : '';
    }
};

// ─── Date Defaults ────────────────────────────
const DateDefaults = {
    init() {
        const checkIn = document.getElementById('checkIn');
        const checkOut = document.getElementById('checkOut');
        if (!checkIn) return;

        const today = new Date();
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);

        const fmt = (d) => d.toISOString().split('T')[0];

        checkIn.min = fmt(today);
        checkIn.value = fmt(today);

        if (checkOut) {
            checkOut.min = fmt(tomorrow);
            checkOut.value = fmt(tomorrow);
            checkIn.addEventListener('change', () => {
                const next = new Date(checkIn.value);
                next.setDate(next.getDate() + 1);
                checkOut.min = fmt(next);
                if (checkOut.value && checkOut.value <= checkIn.value) {
                    checkOut.value = fmt(next);
                }
                // Re-run price calc: nights may have changed
                PriceCalc.update();
            });
        }
    }
};

// ─── Guest Counter ────────────────────────────
const GuestCounter = {
    count: 1,
    minGuests: 1,
    maxGuests: 5,

    getMin() {
        const stayType = document.getElementById('stayType')?.value;
        return PriceCalc.rates[stayType]?.minGuests || 1;
    },

    getMax() {
        const stayType = document.getElementById('stayType')?.value;
        return PriceCalc.rates[stayType]?.maxGuests || 5;
    },

    init() {
        const minus = document.getElementById('guestMinus');
        const plus = document.getElementById('guestPlus');
        const display = document.getElementById('guestCount');
        if (!minus || !plus || !display) return;

        this.minGuests = this.getMin();
        this.maxGuests = this.getMax();

        minus.addEventListener('click', () => {
            if (this.count > this.minGuests) {
                this.count--;
                display.textContent = this.count;
                minus.disabled = this.count <= this.minGuests;
                plus.disabled = this.count >= this.maxGuests;
                this.updatePrice();
            }
        });

        plus.addEventListener('click', () => {
            if (this.count < this.maxGuests) {
                this.count++;
                display.textContent = this.count;
                minus.disabled = false;
                plus.disabled = this.count >= this.maxGuests;
                this.updatePrice();
            }
        });

        minus.disabled = this.count <= this.minGuests;
        plus.disabled = this.count >= this.maxGuests;
    },

    updateMax() {
        this.minGuests = this.getMin();
        this.maxGuests = this.getMax();
        const minus = document.getElementById('guestMinus');
        const plus = document.getElementById('guestPlus');
        const display = document.getElementById('guestCount');
        if (this.count < this.minGuests) this.count = this.minGuests;
        if (this.count > this.maxGuests) {
            this.count = this.maxGuests;
        }
        if (display) display.textContent = this.count;
        if (minus) minus.disabled = this.count <= this.minGuests;
        if (plus) plus.disabled = this.count >= this.maxGuests;
    },

    updatePrice() {
        const stayType = document.getElementById('stayType');
        if (stayType) stayType.dispatchEvent(new Event('change'));
    }
};

// ─── Price Calculator ─────────────────────────
const PriceCalc = {
    rates: {
        tent_overnight: { label: 'FREE', perPerson: false, perNight: true, rate: 0, minGuests: 1, maxGuests: 15 },
        overnight: { label: '₱2,000/night · Solo Camp', perPerson: false, perNight: true, rate: 2000, minGuests: 2, maxGuests: 2 },
        cabin: { label: '₱3,000–₱5,000/night', perPerson: false, perNight: true, minGuests: 3, maxGuests: 10 }
    },

    getRate(type, guests) {
        const info = this.rates[type];
        if (!info) return null;

        if (type === 'cabin') {
            if (guests >= 6) {
                return { rate: 5000, label: '₱5,000/night (6–10 guests)', perPerson: false };
            }
            return { rate: 3000, label: '₱3,000/night (3–5 guests)', perPerson: false };
        }
        
        return { rate: info.rate, label: info.label, perPerson: info.perPerson };
    },

    // Returns the number of nights between checkIn and checkOut.
    // Returns 0 if either date is missing or invalid, or checkOut ≤ checkIn.
    getNights() {
        const inVal  = document.getElementById('checkIn')?.value;
        const outVal = document.getElementById('checkOut')?.value;
        if (!inVal || !outVal) return 0;
        const ms = new Date(outVal) - new Date(inVal);
        const nights = Math.round(ms / 86400000); // 86400000 ms per day
        return nights > 0 ? nights : 0;
    },

    init() {
        const stayType = document.getElementById('stayType');
        const checkIn  = document.getElementById('checkIn');
        const checkOut = document.getElementById('checkOut');
        if (!stayType) return;

        // Recalculate whenever stay type OR either date changes
        stayType.addEventListener('change', () => {
            GuestCounter.updateMax();
            this.update();
        });
        checkIn?.addEventListener('change',  () => this.update());
        checkOut?.addEventListener('change', () => this.update());

        // Inject a "Nights" row into the price breakdown if not already present
        const breakdown = document.getElementById('priceBreakdown');
        if (breakdown && !document.getElementById('priceNightsRow')) {
            const nightsRow = document.createElement('div');
            nightsRow.className = 'price-row';
            nightsRow.id = 'priceNightsRow';
            nightsRow.style.display = 'none'; // hidden for day-use stays
            nightsRow.innerHTML = '<span>Nights</span><span id="priceNights">—</span>';
            // Insert before the total row (last child)
            breakdown.insertBefore(nightsRow, breakdown.lastElementChild);
        }
    },

    update() {
        const type    = document.getElementById('stayType')?.value;
        const guests  = GuestCounter.count;
        const nights  = this.getNights();

        const rateEl      = document.getElementById('priceRate');
        const guestsEl    = document.getElementById('priceGuests');
        const nightsRow   = document.getElementById('priceNightsRow');
        const nightsEl    = document.getElementById('priceNights');
        const totalEl     = document.getElementById('priceTotal');
        const summaryName = document.getElementById('summaryName');
        const summaryDetail = document.getElementById('summaryDetail');

        this.setFreeMode(type === 'tent_overnight');

        if (!type || !this.rates[type]) {
            if (rateEl)    rateEl.textContent    = 'Select stay type';
            if (guestsEl)  guestsEl.textContent  = '—';
            if (nightsEl)  nightsEl.textContent  = '—';
            if (nightsRow) nightsRow.style.display = 'none';
            if (totalEl)   totalEl.textContent   = '—';
            return;
        }

        const info = this.rates[type];
        const rateInfo = this.getRate(type, guests);

        // ── Night count logic ───────────────────────────────────────────
        // perNight stays require checkOut; show the nights row and factor it in.
        let effectiveNights = 1; // fallback so rate × 0 never shows ₱0
        if (info.perNight) {
            effectiveNights = nights > 0 ? nights : 1; // default 1 if checkOut not yet set
        }

        // ── Total calculation ───────────────────────────────────────────
        const total = rateInfo.perPerson
            ? rateInfo.rate * guests * effectiveNights
            : rateInfo.rate * effectiveNights;

        const labels = {
            tent_overnight: 'Tent Fetching',
            overnight:      'Couple Guests Exclusive — Solo Camp',
            cabin:          'Solo Group'
        };

        // ── Update DOM ──────────────────────────────────────────────────
        if (rateEl)   rateEl.textContent  = rateInfo.label;
        if (guestsEl) guestsEl.textContent = type === 'cabin' ? `${guests} pax` : `${guests} guest${guests !== 1 ? 's' : ''}`;

        // Show/hide nights row based on stay type
        if (nightsRow && nightsEl) {
            if (info.perNight) {
                nightsRow.style.display = '';
                nightsEl.textContent = nights > 0
                    ? `${nights} night${nights !== 1 ? 's' : ''}`
                    : '1 night (est.)';
            } else {
                nightsRow.style.display = 'none';
                nightsEl.textContent = '—';
            }
        }

        if (totalEl) totalEl.textContent = type === 'tent_overnight' ? 'FREE' : `₱${total.toLocaleString()}`;

        // Summary bar
        const nightSuffix = info.perNight
            ? ` · ${nights > 0 ? nights + ' night' + (nights !== 1 ? 's' : '') : '1 night (est.)'}`
            : '';
        const guestLabel = type === 'cabin' ? `${guests} pax` : `${guests} guest${guests !== 1 ? 's' : ''}`;
        if (summaryName) summaryName.textContent = labels[type] || type;
        if (summaryDetail) summaryDetail.textContent =
            `${guestLabel}${nightSuffix} · ${type === 'tent_overnight' ? 'FREE' : `₱${total.toLocaleString()}`}`;
    },

    setFreeMode(isFree) {
        document.querySelectorAll('[data-reservation-detail]').forEach(element => {
            element.hidden = isFree;
        });
        const freeMessage = document.getElementById('freeStayMessage');
        const summary = document.getElementById('bookingSummary');
        const submitNote = document.getElementById('bookingSubmitNote');
        const submitLabel = document.getElementById('submitBookingLabel');
        const submitButton = document.getElementById('submitBooking');
        if (freeMessage) freeMessage.hidden = !isFree;
        if (summary) summary.hidden = isFree;
        if (submitNote) submitNote.hidden = isFree;
        if (submitLabel) submitLabel.textContent = isFree ? 'Ok' : 'Confirm Reservation';
        if (submitButton) submitButton.setAttribute('aria-label', isFree ? 'Close free stay details' : 'Submit booking reservation');
    }
};

// ─── Init ─────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    Toast.init();
    BottomNav.init();
    Particles.init();
    ScrollReveal.init();
    StayCards.init();
    BookingTriggers.init();
    BookingSheet.init();
    DateDefaults.init();
    GuestCounter.init();
    PriceCalc.init();
    PublicCalendar.init();

    fetch('/api/features', { headers: { Accept: 'application/json' } })
        .then(response => response.ok ? response.json() : Promise.reject(new Error('Feature settings unavailable')))
        .then(features => {
            document.querySelectorAll('[data-shopping-feature]').forEach(element => {
                element.hidden = features.shoppingEnabled === false;
            });
            document.body.classList.toggle('shopify-listing-theme', features.shopifyListingThemeEnabled === true);
            PartnerAd.show(features.overlayAds);

            const viewCalendarBtn = document.getElementById('viewCalendarBtn');
            if (viewCalendarBtn) {
                viewCalendarBtn.hidden = features.calendarEnabled === false;
            }
        })
        .catch(() => {});
    
    // Initialize price calculation on page load
    setTimeout(() => {
        PriceCalc.update();
        GuestCounter.updatePrice();
    }, 150);
    
    // Header book button
    const headerBookBtn = document.getElementById('headerBookBtn');
    if (headerBookBtn) {
        headerBookBtn.addEventListener('click', () => BookingSheet.open());
    }
    
    // Auth check
    fetch('/api/user')
        .then(res => {
            if (!res.ok) throw new Error('Not authenticated');
            return res.json();
        })
        .then(user => {
            const authBtn = document.getElementById('authBtn');
            if (authBtn && user.id) {
                authBtn.textContent = 'My Profile';
                authBtn.href = '/user/dashboard';
                authBtn.setAttribute('aria-label', `Open ${user.firstName || 'user'} account profile`);
                authBtn.classList.add('header-nav-btn--auth');
            }
        })
        .catch(() => {});
    
    // Weather - Open-Meteo API (free, no key required)
    const weatherWidget = document.getElementById('weatherWidget');
    if (weatherWidget) {
        const weatherIcon = document.getElementById('weatherIcon');
        const weatherTemp = document.getElementById('weatherTemp');
        const weatherDesc = document.getElementById('weatherDesc');
        
        // Gabaldon, Nueva Ecija coordinates
        const lat = 15.4285;
        const lon = 121.4152;
        
        fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code&temperature_unit=celsius`)
            .then(res => res.json())
            .then(data => {
                const temp = Math.round(data.current.temperature_2m);
                const code = data.current.weather_code;
                
                weatherTemp.textContent = `${temp}°C`;
                weatherDesc.textContent = getWeatherDesc(code);
                weatherIcon.innerHTML = getWeatherIcon(code);
            })
            .catch(() => {
                weatherDesc.textContent = 'Unavailable';
            });
        
        function getWeatherDesc(code) {
            const map = {
                0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast',
                45: 'Foggy', 48: 'Depositing rime',
                51: 'Light drizzle', 53: 'Moderate drizzle', 55: 'Dense drizzle',
                61: 'Slight rain', 63: 'Moderate rain', 65: 'Heavy rain',
                71: 'Light snow', 73: 'Moderate snow', 75: 'Heavy snow',
                80: 'Rain showers', 95: 'Thunderstorm', 96: 'Hail'
            };
            return map[code] || 'Unknown';
        }
        
        function getWeatherIcon(code) {
            const ICONS = {
                clear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>',
                cloudy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9z"/></svg>',
                fog: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 16.58A5 5 0 0 0 18 7h-1.26A8 8 0 1 0 4 15.25"/></svg>',
                rain: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 13v8"/><path d="M8 13v8"/><path d="M12 15v8"/><line x1="4" y1="4" x2="20" y2="20"/></svg>',
                snow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12h20"/><path d="M2 16h20"/><path d="M2 8h20"/><circle cx="12" cy="8" r="2"/><circle cx="8" cy="16" r="2"/><circle cx="16" cy="16" r="2"/></svg>',
                storm: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 16.9A5 5 0 0 0 18 7h-1.26a8 8 0 1 0-11.62 9"/><polyline points="13 11 9 17 15 17 11 23"/></svg>'
            };
            if (code === 0) return ICONS.clear;
            if (code <= 3) return ICONS.cloudy;
            if (code >= 45 && code <= 48) return ICONS.fog;
            if (code >= 51 && code <= 67) return ICONS.rain;
            if (code >= 71 && code <= 77) return ICONS.snow;
            return ICONS.storm;
        }
    }
});
