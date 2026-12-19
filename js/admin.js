// Admin Dashboard JavaScript
document.addEventListener('DOMContentLoaded', () => {
    initNavigation();
    initSidebar();
    loadStats();
    setCurrentDate();

    document.getElementById('refreshBtn')?.addEventListener('click', () => {
        loadStats();
    });

    document.getElementById('exportBtn')?.addEventListener('click', exportBookings);
    document.getElementById('saveSettingsBtn')?.addEventListener('click', saveSettings);
    document.getElementById('settingsAddUserForm')?.addEventListener('submit', addUserFromSettings);
    document.getElementById('settingsAddAdminForm')?.addEventListener('submit', grantAdminRole);
    document.getElementById('googleSheetsConnectForm')?.addEventListener('submit', connectGoogleSheets);
    document.getElementById('googleSheetsSyncBtn')?.addEventListener('click', syncGoogleSheets);
    document.getElementById('googleSheetsDisconnectBtn')?.addEventListener('click', disconnectGoogleSheets);
    document.getElementById('settingShoppingEnabled')?.addEventListener('change', updateShoppingFeature);
    document.getElementById('settingShopifyListingThemeEnabled')?.addEventListener('change', updateShopifyListingTheme);
    document.getElementById('settingCalendarEnabled')?.addEventListener('change', updateCalendarFeature);
    document.getElementById('overlayAdForm')?.addEventListener('submit', saveOverlayAd);
    document.getElementById('clearCacheBtn')?.addEventListener('click', clearCacheData);
    document.getElementById('newBookingBtn')?.addEventListener('click', openNewBookingModal);
    document.getElementById('newBookingClose')?.addEventListener('click', closeNewBookingModal);
    document.getElementById('cancelNewBooking')?.addEventListener('click', closeNewBookingModal);
    document.getElementById('newBookingOverlay')?.addEventListener('click', closeNewBookingModal);
    document.getElementById('newBookingForm')?.addEventListener('submit', handleNewBooking);
    document.getElementById('newBookingStayType')?.addEventListener('change', updateAdminGuestLimits);
    document.getElementById('addProductBtn')?.addEventListener('click', () => openProductEditor());
    document.getElementById('productEditorClose')?.addEventListener('click', closeProductEditor);
    document.getElementById('productEditorCancel')?.addEventListener('click', closeProductEditor);
    document.getElementById('productEditorOverlay')?.addEventListener('click', closeProductEditor);
    document.getElementById('productEditorForm')?.addEventListener('submit', saveProduct);
    document.getElementById('usersSearchInput')?.addEventListener('input', event => {
        const query = event.target.value.trim().toLowerCase();
        renderUsers(allUsers.filter(user =>
            `${user.firstName || ''} ${user.lastName || ''}`.toLowerCase().includes(query) ||
            user.email?.toLowerCase().includes(query) ||
            user.phone?.toLowerCase().includes(query)
        ));
    });
});

let currentPage = 'dashboard';
let allBookings = [];
let allUsers = [];
let allAdmins = [];
let currentFilter = 'all';
let currentMonth = new Date();

async function getApiError(response, fallback) {
    if (response.status === 401) {
        window.location.href = '/login';
        return 'Admin session expired';
    }
    const data = await response.json().catch(() => ({}));
    return data.error || data.message || fallback;
}

function setCurrentDate() {
    const dateEl = document.getElementById('dashboardDate');
    if (dateEl) {
        const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
        dateEl.textContent = new Date().toLocaleDateString('en-US', options);
    }
}

function initNavigation() {
    const sidebarLinks = document.querySelectorAll('.sidebar-link');
    sidebarLinks.forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const page = link.dataset.page;
            navigateTo(page);
        });
    });
}

function navigateTo(page, { load = true } = {}) {
    currentPage = page;
    
    document.querySelectorAll('.sidebar-link').forEach(l => l.classList.remove('active'));
    document.querySelector(`.sidebar-link[data-page="${page}"]`)?.classList.add('active');
    
    document.querySelectorAll('.admin-page').forEach(p => p.style.display = 'none');
    
    const pageEl = document.getElementById(`${page}Page`);
    if (pageEl) {
        pageEl.style.display = 'block';
    }

    if (!load) return;
    switch (page) {
        case 'dashboard':
            loadStats();
            break;
        case 'bookings':
            loadAllBookings();
            break;
        case 'calendar':
            renderCalendar();
            break;
        case 'analytics':
            loadAnalytics();
            break;
        case 'shopping':
            loadShoppingCarts();
            break;
        case 'users':
            loadUsers();
            break;
        case 'settings':
            loadSettings();
            loadAccountSettings();
            loadGoogleSheetsStatus();
            loadShoppingFeature();
            loadOverlayAd();
            loadCalendarFeature();
            break;
    }
}

function initSidebar() {
    const toggleBtn = document.getElementById('sidebarToggle');
    const sidebar = document.getElementById('adminSidebar');
    const overlay = document.getElementById('sidebarOverlay');
    
    if (toggleBtn && sidebar) {
        toggleBtn.addEventListener('click', () => {
            sidebar.classList.toggle('open');
            overlay?.classList.toggle('show');
        });
        
        overlay?.addEventListener('click', () => {
            sidebar.classList.remove('open');
            overlay.classList.remove('show');
        });
    }

    const profileBtn = document.getElementById('userProfileBtn');
    const profileMenu = document.getElementById('profileMenu');
    
    if (profileBtn && profileMenu) {
        profileBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const isOpen = profileMenu.getAttribute('aria-hidden') !== 'true';
            profileMenu.setAttribute('aria-hidden', !isOpen);
        });
        
        document.addEventListener('click', () => {
            profileMenu.setAttribute('aria-hidden', 'true');
        });
    }

    // Filter tabs
    document.querySelectorAll('.filter-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            tab.closest('.filter-tabs')?.querySelectorAll('.filter-tab').forEach(t => {
                t.classList.remove('active');
                t.setAttribute('aria-selected', 'false');
            });
            tab.classList.add('active');
            tab.setAttribute('aria-selected', 'true');
            currentFilter = tab.dataset.filter;
            filterBookings(document.getElementById('bookingsSearchInput')?.value || '');
        });
    });

    document.getElementById('bookingsSearchInput')?.addEventListener('input', event => {
        filterBookings(event.target.value);
    });

    // Calendar navigation
    document.getElementById('prevMonthBtn')?.addEventListener('click', () => {
        currentMonth.setMonth(currentMonth.getMonth() - 1);
        renderCalendar();
    });
    
    document.getElementById('nextMonthBtn')?.addEventListener('click', () => {
        currentMonth.setMonth(currentMonth.getMonth() + 1);
        renderCalendar();
    });

    // Analytics period
    document.getElementById('analyticsPeriod')?.addEventListener('change', loadAnalytics);
}

// Booking Functions
async function loadAllBookings() {
    const list = document.getElementById('allBookingsList');
    if (!list) return;
    
    list.innerHTML = '<div class="empty-state"><div class="empty-state__icon">📋</div><h3 class="empty-state__title">Loading...</h3></div>';
    
    try {
        const res = await fetch('/api/admin/bookings');
        if (!res.ok) throw new Error(await getApiError(res, 'Failed to load bookings'));
        const data = await res.json();
        allBookings = data.bookings || [];
        
        renderAllBookings(allBookings);
        updateBookingTabs(allBookings);
    } catch (err) {
        console.error(err);
    }
}

function createBookingCard(b) {
    return `
        <div class="booking-card" data-id="${b.id}">
            <div class="booking-card__header">
                <span class="booking-card__name">${escapeHtml(b.name)}</span>
                <span class="booking-card__status booking-card__status--${b.status}">${b.status}</span>
            </div>
            <div class="booking-card__body">
                <div class="booking-card__detail">
                    <span class="booking-card__label">Email</span>
                    <span>${escapeHtml(b.email)}</span>
                </div>
                <div class="booking-card__detail">
                    <span class="booking-card__label">Phone</span>
                    <span>${escapeHtml(b.phone || '-')}</span>
                </div>
                <div class="booking-card__detail">
                    <span class="booking-card__label">Stay</span>
                    <span>${getStayTypeLabel(b.stayType)}</span>
                </div>
                <div class="booking-card__detail">
                    <span class="booking-card__label">Check-in</span>
                    <span>${b.checkIn || '-'}</span>
                </div>
                <div class="booking-card__detail">
                    <span class="booking-card__label">Check-out</span>
                    <span>${b.checkOut || '-'}</span>
                </div>
                <div class="booking-card__detail">
                    <span class="booking-card__label">Guests</span>
                    <span>${b.guests}${b.vehicles ? ` (+${b.vehicles} vehicle)` : ''}</span>
                </div>
                ${b.totalPrice != null ? `
                <div class="booking-card__detail">
                    <span class="booking-card__label">Total</span>
                    <span style="font-weight:700;color:var(--forest)">${Number(b.totalPrice) === 0 ? 'FREE' : `₱${Number(b.totalPrice).toLocaleString()}`}</span>
                </div>
                <div class="booking-card__detail">
                    <span class="booking-card__label">Pricing</span>
                    <span>${escapeHtml(b.pricingLabel || '-')}</span>
                </div>
                ` : ''}
                ${b.notes ? `
                <div class="booking-card__detail" style="grid-column: 1 / -1;">
                    <span class="booking-card__label">Notes</span>
                    <span style="font-size:0.85em;color:var(--stone)">${escapeHtml(b.notes)}</span>
                </div>
                ` : ''}
                <div class="booking-card__detail">
                    <span class="booking-card__label">ID</span>
                    <span style="font-family:monospace;font-size:0.8em">${b.id}</span>
                </div>
            </div>
            <div class="booking-card__actions">
                <button class="btn btn-sm btn-primary" onclick="sendEmail('${b.id}')" title="Send confirmation email">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
                        <polyline points="22,6 12,13 2,6"/>
                    </svg>
                    Email
                </button>
                ${b.status === 'pending' ? `<button class="btn btn-sm btn-success" onclick="updateBooking('${b.id}', 'confirmed')">Confirm</button>` : ''}
                ${b.status === 'confirmed' ? `<button class="btn btn-sm btn-warning" onclick="updateBooking('${b.id}', 'completed')">Complete</button>` : ''}
                ${b.status !== 'cancelled' && b.status !== 'completed' ? `<button class="btn btn-sm btn-danger" onclick="updateBooking('${b.id}', 'cancelled')">Cancel</button>` : ''}
                <button class="btn btn-sm btn-ghost" onclick="deleteBooking('${b.id}')" style="color:#E57373;">Delete</button>
            </div>
        </div>
    `;
}

function renderAllBookings(bookings) {
    const list = document.getElementById('allBookingsList');
    if (!list) return;
    
    if (!bookings.length) {
        list.innerHTML = '<div class="empty-state"><div class="empty-state__icon">📋</div><h3 class="empty-state__title">No bookings found</h3></div>';
        return;
    }
    
    list.innerHTML = bookings.map(b => createBookingCard(b)).join('');
}

function filterBookings(search = '') {
    let filtered = allBookings;
    
    if (currentFilter !== 'all') {
        filtered = filtered.filter(b =>
            b.status === currentFilter
        );
    }
    
    if (search) {
        const s = search.toLowerCase();
        filtered = filtered.filter(b => 
            b.name?.toLowerCase().includes(s) || 
            b.email?.toLowerCase().includes(s) || 
            b.id?.toLowerCase().includes(s)
        );
    }
    
    renderAllBookings(filtered);
}

function updateCounts(bookings) {
    const pending = bookings.filter(b => b.status === 'pending').length;
    const confirmed = bookings.filter(b => b.status === 'confirmed').length;
    const completed = bookings.filter(b => b.status === 'completed').length;
    const cancelled = bookings.filter(b => b.status === 'cancelled').length;
    const total = bookings.length;
    
    const pendingBadge = document.getElementById('sidebarPendingCount');
    if (pendingBadge) pendingBadge.textContent = pending;
    
    const totalBadge = document.getElementById('sidebarTotalCount');
    if (totalBadge) totalBadge.textContent = total;
    
    const totalEl = document.getElementById('statTotal');
    if (totalEl) totalEl.textContent = total;
    
    const pendingEl = document.getElementById('statPending');
    if (pendingEl) pendingEl.textContent = pending;
    
    const confirmedEl = document.getElementById('statConfirmed');
    if (confirmedEl) confirmedEl.textContent = confirmed + completed;
    
    const cancelledEl = document.getElementById('statCancelled');
    if (cancelledEl) cancelledEl.textContent = cancelled;

    // Tab counts
}

function updateBookingTabs(bookings) {
    const all = bookings.length;
    const pending = bookings.filter(b => b.status === 'pending').length;
    const confirmed = bookings.filter(b => b.status === 'confirmed').length;
    const completed = bookings.filter(b => b.status === 'completed').length;
    const cancelled = bookings.filter(b => b.status === 'cancelled').length;
    
    document.getElementById('bookingsTabAll').textContent = all;
    document.getElementById('bookingsTabPending').textContent = pending;
    document.getElementById('bookingsTabConfirmed').textContent = confirmed;
    document.getElementById('bookingsTabCompleted').textContent = completed;
    document.getElementById('bookingsTabCancelled').textContent = cancelled;
}

async function loadStats() {
    try {
        const res = await fetch('/api/admin/bookings');
        if (!res.ok) throw new Error(await getApiError(res, 'Failed to load statistics'));
        const data = await res.json();
        allBookings = data.bookings || [];
        updateCounts(allBookings);
    } catch (err) {
        console.error(err);
    }
}

async function updateBooking(id, status) {
    try {
        const res = await fetch(`/api/admin/bookings/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status })
        });
        
        if (!res.ok) throw new Error(await getApiError(res, 'Update failed'));
        
        showToast(`Booking ${status}`, 'success');
        
        if (currentPage === 'dashboard') {
            loadStats();
        } else if (currentPage === 'bookings') {
            loadAllBookings();
        }
    } catch (err) {
        showToast(err.message || 'Failed to update booking', 'error');
    }
}

async function deleteBooking(id) {
    if (!confirm('Are you sure you want to delete this booking?')) return;
    
    try {
        const res = await fetch(`/api/admin/bookings/${id}`, {
            method: 'DELETE'
        });
        
        if (!res.ok) throw new Error(await getApiError(res, 'Delete failed'));
        
        showToast('Booking deleted', 'success');
        
        if (currentPage === 'dashboard') {
            loadStats();
        } else if (currentPage === 'bookings') {
            loadAllBookings();
        }
    } catch (err) {
        showToast(err.message || 'Failed to delete booking', 'error');
    }
}

// Calendar
function renderCalendar() {
    const monthLabel = document.getElementById('calendarMonthLabel');
    const daysContainer = document.getElementById('calendarDays');
    
    if (!monthLabel || !daysContainer) return;
    
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    
    monthLabel.textContent = currentMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startDay = firstDay.getDay();
    const totalDays = lastDay.getDate();
    
    const today = new Date();
    let html = '';
    
    // Previous month days
    const prevMonthDays = new Date(year, month, 0).getDate();
    for (let i = startDay - 1; i >= 0; i--) {
        html += `<div class="calendar-day calendar-day--other-month"><span class="calendar-day__num">${prevMonthDays - i}</span></div>`;
    }
    
    // Current month days
    for (let day = 1; day <= totalDays; day++) {
        const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const dayBookings = allBookings.filter(b => b.checkIn === dateStr);
        const isToday = today.getDate() === day && today.getMonth() === month && today.getFullYear() === year;
        const isPast = new Date(dateStr) < new Date(today.toDateString());
        
        html += `
            <div class="calendar-day ${isToday ? 'calendar-day--today' : ''} ${!isPast ? 'calendar-day--clickable' : ''}" data-date="${dateStr}" ${!isPast ? `onclick="openNewBookingForDate('${dateStr}')"` : ''}>
                <span class="calendar-day__num">${day}</span>
                <div class="calendar-day__bookings">
                    ${dayBookings.slice(0, 2).map(b => `
                        <div class="calendar-day__booking calendar-day__booking--${b.status}">${escapeHtml(b.name)}</div>
                    `).join('')}
                    ${dayBookings.length > 2 ? `<div class="calendar-day__booking">+${dayBookings.length - 2} more</div>` : ''}
                </div>
            </div>
        `;
    }
    
    // Next month days
    const remaining = 42 - (startDay + totalDays);
    for (let i = 1; i <= remaining; i++) {
        html += `<div class="calendar-day calendar-day--other-month"><span class="calendar-day__num">${i}</span></div>`;
    }
    
    daysContainer.innerHTML = html;
}

// Analytics
async function loadAnalytics() {
    try {
        const response = await fetch('/api/admin/bookings');
        if (!response.ok) throw new Error(await getApiError(response, 'Failed to load analytics'));
        allBookings = (await response.json()).bookings || [];
    } catch (error) {
        showToast(error.message, 'error');
        return;
    }
    const period = document.getElementById('analyticsPeriod')?.value || 30;
    const days = parseInt(period);
    
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - days);
    
    const filteredBookings = allBookings.filter(b => {
        const created = new Date(b.createdAt);
        return created >= cutoffDate;
    });
    
    document.getElementById('analyticsTotalBookings').textContent = filteredBookings.length;
    
    const revenue = filteredBookings
        .filter(booking => booking.status === 'confirmed' || booking.status === 'completed')
        .reduce((sum, booking) => sum + (Number(booking.totalPrice) || 0), 0);
    document.getElementById('analyticsRevenue').textContent = `₱${revenue.toLocaleString()}`;
    
    // Occupancy (placeholder)
    const occupancy = Math.min(85, Math.round((filteredBookings.length / 50) * 100));
    document.getElementById('analyticsOccupancy').textContent = `${occupancy}%`;
    document.getElementById('occupancyProgress').style.width = `${occupancy}%`;
    
    // Avg guests
    const totalGuests = filteredBookings.reduce((sum, b) => sum + (b.guests || 0), 0);
    const avgGuests = filteredBookings.length ? Math.round(totalGuests / filteredBookings.length) : 0;
    document.getElementById('analyticsAvgGuests').textContent = avgGuests;
    
    // Stay type breakdown
    const stayTypes = {};
    filteredBookings.forEach(b => {
        stayTypes[b.stayType] = (stayTypes[b.stayType] || 0) + 1;
    });
    
    const stayTypeList = document.getElementById('stayTypeBreakdown');
    stayTypeList.innerHTML = Object.entries(stayTypes).map(([type, count]) => `
        <div class="analytics-breakdown__item">
            <span class="analytics-breakdown__label">
                <span class="analytics-breakdown__dot" style="background: var(--forest)"></span>
                ${getStayTypeLabel(type)}
            </span>
            <span class="analytics-breakdown__value">${count}</span>
        </div>
    `).join('') || '<p style="color:var(--stone)">No data</p>';
    
    // Status breakdown
    const statuses = { pending: 0, confirmed: 0, completed: 0, cancelled: 0 };
    filteredBookings.forEach(b => {
        statuses[b.status] = (statuses[b.status] || 0) + 1;
    });
    
    const statusColors = { pending: '#E8B84B', confirmed: 'var(--sage)', completed: 'var(--moss)', cancelled: '#E57373' };
    const statusList = document.getElementById('statusBreakdown');
    statusList.innerHTML = Object.entries(statuses).map(([status, count]) => `
        <div class="analytics-breakdown__item">
            <span class="analytics-breakdown__label">
                <span class="analytics-breakdown__dot" style="background: ${statusColors[status]}"></span>
                ${status}
            </span>
            <span class="analytics-breakdown__value">${count}</span>
        </div>
    `).join('') || '<p style="color:var(--stone)">No data</p>';
}

// Users
async function loadUsers() {
    try {
        const res = await fetch('/api/admin/users');
        if (!res.ok) throw new Error(await getApiError(res, 'Failed to load users'));
        const data = await res.json();
        allUsers = data.users || [];
        renderUsers(allUsers);
    } catch (err) {
        console.error(err);
        document.getElementById('usersTableBody').innerHTML = '<tr><td colspan="6" style="text-align:center;padding:20px">Error loading users</td></tr>';
    }
}

function renderUsers(users) {
    const tbody = document.getElementById('usersTableBody');
    if (!tbody) return;
    
    if (!users.length) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:20px;color:var(--stone)">No users found</td></tr>';
        return;
    }
    
    tbody.innerHTML = users.map(u => `
        <tr>
            <td class="users-table__name">${escapeHtml(u.firstName || '')} ${escapeHtml(u.lastName || '')}</td>
            <td class="users-table__email">${escapeHtml(u.email)}</td>
            <td>${escapeHtml(u.phone || '-')}</td>
            <td>${u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '-'}</td>
            <td>${u.bookingCount || 0}</td>
            <td class="users-table__actions">
                <button class="btn btn-ghost btn-sm" onclick="viewUser('${u.id}')">View</button>
                <button class="btn btn-danger btn-sm" onclick="deleteUser('${u.id}')">Remove</button>
            </td>
        </tr>
    `).join('');
}

// Settings
function loadSettings() {
    // Load from localStorage or use defaults
    const settings = JSON.parse(localStorage.getItem('adminSettings') || '{}');
    
    document.getElementById('settingResortName').value = settings.resortName || 'CampDalisan';
    document.getElementById('settingContactEmail').value = settings.contactEmail || 'campdalisan@gmail.com';
    document.getElementById('settingPhone').value = settings.phone || '+63 912 345 6789';
    document.getElementById('settingAddress').value = settings.address || 'CampDalisan, Gabaldon, Nueva Ecija';
    document.getElementById('settingMaxGuests').value = settings.maxGuests || 20;
    document.getElementById('settingMaxVehicles').value = settings.maxVehicles || 5;
    document.getElementById('settingMinStay').value = settings.minStay || 1;
    document.getElementById('settingAutoConfirm').checked = settings.autoConfirm !== false;
    document.getElementById('settingEmailNotif').checked = settings.emailNotif !== false;
    document.getElementById('settingBookingNotif').checked = settings.bookingNotif !== false;
}

function renderShoppingFeature(enabled) {
    const toggle = document.getElementById('settingShoppingEnabled');
    const status = document.getElementById('shoppingFeatureStatus');
    if (toggle) toggle.checked = enabled;
    if (status) {
        status.textContent = enabled ? 'Shopping is enabled' : 'Shopping is disabled';
        status.classList.toggle('is-connected', enabled);
    }
}

function renderShopifyListingTheme(enabled) {
    const toggle = document.getElementById('settingShopifyListingThemeEnabled');
    const status = document.getElementById('shopifyListingThemeStatus');
    if (toggle) toggle.checked = enabled;
    if (status) {
        status.textContent = enabled ? 'Shopify-style product listing is active' : 'Classic product listing is active';
        status.classList.toggle('is-connected', enabled);
    }
}

async function loadShoppingFeature() {
    try {
        const response = await fetch('/api/admin/features');
        if (!response.ok) throw new Error(await getApiError(response, 'Failed to load shopping setting'));
        const features = await response.json();
        renderShoppingFeature(features.shoppingEnabled !== false);
        renderShopifyListingTheme(features.shopifyListingThemeEnabled === true);
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function updateShopifyListingTheme(event) {
    const toggle = event.currentTarget;
    const enabled = toggle.checked;
    toggle.disabled = true;
    try {
        const response = await fetch('/api/admin/features/shopify-listing-theme', {
            method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled })
        });
        if (!response.ok) throw new Error(await getApiError(response, 'Failed to update product-listing theme'));
        renderShopifyListingTheme(enabled);
        showToast(`Shopify product listing ${enabled ? 'enabled' : 'disabled'}`, 'success');
    } catch (error) {
        renderShopifyListingTheme(!enabled);
        showToast(error.message, 'error');
    } finally {
        toggle.disabled = false;
    }
}

async function updateShoppingFeature(event) {
    const toggle = event.currentTarget;
    const enabled = toggle.checked;
    toggle.disabled = true;
    try {
        const response = await fetch('/api/admin/features/shopping', {
            method: 'PUT', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabled })
        });
        if (!response.ok) throw new Error(await getApiError(response, 'Failed to update shopping setting'));
        renderShoppingFeature(enabled);
        showToast(`Shopping ${enabled ? 'enabled' : 'disabled'}`, 'success');
    } catch (error) {
        renderShoppingFeature(!enabled);
        showToast(error.message, 'error');
    } finally {
        toggle.disabled = false;
    }
}

function renderCalendarFeature(enabled) {
    const toggle = document.getElementById('settingCalendarEnabled');
    const status = document.getElementById('calendarFeatureStatus');
    if (toggle) toggle.checked = enabled;
    if (status) {
        status.textContent = enabled ? 'Calendar view is enabled' : 'Calendar view is disabled';
        status.classList.toggle('is-connected', enabled);
    }
}

async function loadCalendarFeature() {
    try {
        const response = await fetch('/api/admin/features');
        if (!response.ok) throw new Error(await getApiError(response, 'Failed to load calendar setting'));
        const features = await response.json();
        renderCalendarFeature(features.calendarEnabled === true);
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function updateCalendarFeature(event) {
    const toggle = event.currentTarget;
    const enabled = toggle.checked;
    toggle.disabled = true;
    try {
        const response = await fetch('/api/admin/features/calendar', {
            method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled })
        });
        if (!response.ok) throw new Error(await getApiError(response, 'Failed to update calendar setting'));
        renderCalendarFeature(enabled);
        showToast(`Calendar view ${enabled ? 'enabled' : 'disabled'}`, 'success');
    } catch (error) {
        renderCalendarFeature(!enabled);
        showToast(error.message, 'error');
    } finally {
        toggle.disabled = false;
    }
}

function renderOverlayAds(overlayAds = []) {
    const list = document.getElementById('overlayAdList');
    if (!list) return;
    list.innerHTML = overlayAds.length ? overlayAds.map(ad => `
        <div class="settings-account-row partner-overlay-row">
            <div><img class="partner-overlay-row__logo" src="${escapeHtml(ad.logoUrl)}" alt=""><strong>${escapeHtml(ad.partnerName)}</strong><span>${escapeHtml(ad.destinationUrl)}</span></div>
            <button class="btn btn-danger btn-sm" type="button" onclick="deleteOverlayAd('${ad.id}')">Delete</button>
        </div>`).join('') : '<p class="settings-help">No partner overlays yet.</p>';
}

async function loadOverlayAd() {
    try {
        const response = await fetch('/api/admin/features');
        if (!response.ok) throw new Error(await getApiError(response, 'Failed to load partner ad setting'));
        renderOverlayAds((await response.json()).overlayAds || []);
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function saveOverlayAd(event) {
    event.preventDefault();
    const button = event.currentTarget.querySelector('button[type="submit"]');
    const file = document.getElementById('settingOverlayLogoFile').files[0];
    if (!file) return showToast('Choose a partner logo to import', 'error');
    if (file.size > 2 * 1024 * 1024) return showToast('Partner logo must be smaller than 2 MB', 'error');
    const logoData = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Unable to read the selected logo'));
        reader.readAsDataURL(file);
    });
    const payload = {
        partnerName: document.getElementById('settingOverlayPartnerName').value,
        logoData,
        destinationUrl: document.getElementById('settingOverlayDestinationUrl').value
    };
    button.disabled = true;
    try {
        const response = await fetch('/api/admin/features/overlay-ads', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
        });
        if (!response.ok) throw new Error(await getApiError(response, 'Failed to add partner ad'));
        const data = await response.json();
        event.currentTarget.reset();
        renderOverlayAds(data.overlayAds || []);
        showToast('Partner overlay added', 'success');
    } catch (error) {
        showToast(error.message, 'error');
    } finally {
        button.disabled = false;
    }
}

async function deleteOverlayAd(id) {
    if (!confirm('Delete this partner overlay and its imported logo?')) return;
    try {
        const response = await fetch(`/api/admin/features/overlay-ads/${encodeURIComponent(id)}`, { method: 'DELETE' });
        if (!response.ok) throw new Error(await getApiError(response, 'Failed to delete partner ad'));
        renderOverlayAds((await response.json()).overlayAds || []);
        showToast('Partner overlay deleted', 'success');
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function loadGoogleSheetsStatus() {
    const status = document.getElementById('googleSheetsStatus');
    try {
        const response = await fetch('/api/admin/google-sheets');
        if (!response.ok) throw new Error(await getApiError(response, 'Failed to load Google Sheets connection'));
        const data = await response.json();
        document.getElementById('googleSheetsSpreadsheetId').value = data.spreadsheetId || '';
        const credentialNote = data.credentialsConfigured ? '' : ' Server credentials are not configured.';
        status.className = `settings-sync-status ${data.connected ? 'is-connected' : ''}`;
        status.textContent = data.connected
            ? `Connected to ${data.workbookName}${data.lastSync ? ` · Last synced ${new Date(data.lastSync).toLocaleString()}` : ''}`
            : `Not connected.${credentialNote}`;
        document.getElementById('googleSheetsSyncBtn').disabled = !data.connected;
        document.getElementById('googleSheetsDisconnectBtn').disabled = !data.connected;
    } catch (error) {
        status.textContent = error.message;
    }
}

async function connectGoogleSheets(event) {
    event.preventDefault();
    const button = document.getElementById('googleSheetsConnectBtn');
    button.disabled = true;
    try {
        const response = await fetch('/api/admin/google-sheets/connect', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ spreadsheetId: document.getElementById('googleSheetsSpreadsheetId').value })
        });
        if (!response.ok) throw new Error(await getApiError(response, 'Failed to connect Google Sheets'));
        const data = await response.json();
        showToast(`Connected and synced ${data.rowCount} bookings`, 'success');
        await loadGoogleSheetsStatus();
    } catch (error) {
        showToast(error.message, 'error');
    } finally {
        button.disabled = false;
    }
}

async function syncGoogleSheets() {
    const button = document.getElementById('googleSheetsSyncBtn');
    button.disabled = true;
    try {
        const response = await fetch('/api/admin/google-sheets/sync', { method: 'POST' });
        if (!response.ok) throw new Error(await getApiError(response, 'Google Sheets sync failed'));
        const data = await response.json();
        showToast(`Synced ${data.rowCount} bookings`, 'success');
        await loadGoogleSheetsStatus();
    } catch (error) {
        showToast(error.message, 'error');
    } finally {
        button.disabled = false;
    }
}

async function disconnectGoogleSheets() {
    if (!confirm('Disconnect campdalisan_bookings? Existing spreadsheet data will not be deleted.')) return;
    const response = await fetch('/api/admin/google-sheets', { method: 'DELETE' });
    if (!response.ok) return showToast(await getApiError(response, 'Failed to disconnect'), 'error');
    showToast('Google Sheets disconnected', 'success');
    await loadGoogleSheetsStatus();
}

async function loadAccountSettings() {
    const usersList = document.getElementById('settingsUsersList');
    const adminsList = document.getElementById('settingsAdminsList');
    if (usersList) usersList.innerHTML = '<p class="settings-help">Loading users...</p>';
    if (adminsList) adminsList.innerHTML = '<p class="settings-help">Loading administrators...</p>';
    try {
        const [usersResponse, adminsResponse] = await Promise.all([
            fetch('/api/admin/users'),
            fetch('/api/admin/roles')
        ]);
        if (!usersResponse.ok) throw new Error(await getApiError(usersResponse, 'Failed to load users'));
        if (!adminsResponse.ok) throw new Error(await getApiError(adminsResponse, 'Failed to load administrators'));
        allUsers = (await usersResponse.json()).users || [];
        allAdmins = (await adminsResponse.json()).admins || [];
        renderSettingsUsers();
        renderSettingsAdmins();
    } catch (error) {
        if (usersList) usersList.innerHTML = `<p class="settings-help">${escapeHtml(error.message)}</p>`;
        if (adminsList) adminsList.innerHTML = `<p class="settings-help">${escapeHtml(error.message)}</p>`;
    }
}

function renderSettingsUsers() {
    const list = document.getElementById('settingsUsersList');
    if (!list) return;
    list.innerHTML = allUsers.length ? allUsers.map(user => `
        <div class="settings-account-row">
            <div><strong>${escapeHtml(`${user.firstName || ''} ${user.lastName || ''}`.trim())}</strong><span>${escapeHtml(user.email)}</span></div>
            <button class="btn btn-danger btn-sm" type="button" onclick="deleteUser('${user.id}')">Remove</button>
        </div>`).join('') : '<p class="settings-help">No user accounts.</p>';
}

function renderSettingsAdmins() {
    const list = document.getElementById('settingsAdminsList');
    if (!list) return;
    list.innerHTML = allAdmins.length ? allAdmins.map(admin => `
        <div class="settings-account-row">
            <div><strong>${escapeHtml(admin.displayName || admin.email)}</strong><span>${escapeHtml(admin.email)}${admin.current ? ' · Current account' : ''}</span></div>
            ${admin.current ? '<span class="settings-role-badge">Current</span>' : `<button class="btn btn-danger btn-sm" type="button" onclick="revokeAdminRole('${admin.id}')">Revoke</button>`}
        </div>`).join('') : '<p class="settings-help">No administrator accounts.</p>';
}

async function addUserFromSettings(event) {
    event.preventDefault();
    const button = event.currentTarget.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
        const response = await fetch('/api/admin/users', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                firstName: document.getElementById('settingsUserFirstName').value,
                lastName: document.getElementById('settingsUserLastName').value,
                email: document.getElementById('settingsUserEmail').value,
                phone: document.getElementById('settingsUserPhone').value,
                password: document.getElementById('settingsUserPassword').value
            })
        });
        if (!response.ok) throw new Error(await getApiError(response, 'Failed to add user'));
        event.currentTarget.reset();
        await loadAccountSettings();
        showToast('User created and verified', 'success');
    } catch (error) {
        showToast(error.message, 'error');
    } finally {
        button.disabled = false;
    }
}

async function deleteUser(id) {
    const user = allUsers.find(item => String(item.id) === String(id));
    if (!user || !confirm(`Remove ${user.email}? Their historical bookings and orders will remain.`)) return;
    try {
        const response = await fetch(`/api/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE' });
        if (!response.ok) throw new Error(await getApiError(response, 'Failed to remove user'));
        allUsers = allUsers.filter(item => String(item.id) !== String(id));
        renderUsers(allUsers);
        renderSettingsUsers();
        showToast('User removed', 'success');
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function grantAdminRole(event) {
    event.preventDefault();
    const button = event.currentTarget.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
        const response = await fetch('/api/admin/roles', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: document.getElementById('settingsAdminEmail').value })
        });
        if (!response.ok) throw new Error(await getApiError(response, 'Failed to grant administrator role'));
        event.currentTarget.reset();
        await loadAccountSettings();
        showToast('Administrator role granted', 'success');
    } catch (error) {
        showToast(error.message, 'error');
    } finally {
        button.disabled = false;
    }
}

async function revokeAdminRole(id) {
    const admin = allAdmins.find(item => String(item.id) === String(id));
    if (!admin || !confirm(`Revoke administrator access for ${admin.email}?`)) return;
    try {
        const response = await fetch(`/api/admin/roles/${encodeURIComponent(id)}`, { method: 'DELETE' });
        if (!response.ok) throw new Error(await getApiError(response, 'Failed to revoke administrator role'));
        await loadAccountSettings();
        showToast('Administrator role removed', 'success');
    } catch (error) {
        showToast(error.message, 'error');
    }
}

function saveSettings() {
    const settings = {
        resortName: document.getElementById('settingResortName').value,
        contactEmail: document.getElementById('settingContactEmail').value,
        phone: document.getElementById('settingPhone').value,
        address: document.getElementById('settingAddress').value,
        maxGuests: parseInt(document.getElementById('settingMaxGuests').value),
        maxVehicles: parseInt(document.getElementById('settingMaxVehicles').value),
        minStay: parseInt(document.getElementById('settingMinStay').value),
        autoConfirm: document.getElementById('settingAutoConfirm').checked,
        emailNotif: document.getElementById('settingEmailNotif').checked,
        bookingNotif: document.getElementById('settingBookingNotif').checked
    };
    
    localStorage.setItem('adminSettings', JSON.stringify(settings));
    showToast('Settings saved successfully', 'success');
}

async function clearCacheData() {
    if (!confirm('This will clear local dashboard settings and the offline browser cache. Continue?')) {
        return;
    }
    
    // Clear localStorage
    localStorage.clear();
    
    // Clear sessionStorage
    sessionStorage.clear();

    if ('caches' in window) {
        const cacheNames = await caches.keys();
        await Promise.all(cacheNames.map(name => caches.delete(name)));
    }
    
    // Reload page to apply changes
    showToast('Cache cleared. Reloading...', 'success');
    setTimeout(() => {
        window.location.reload();
    }, 1000);
}

// Utilities
function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function getStayTypeLabel(type) {
    const labels = {
        'tent_overnight': 'Tent Fetching',
        'overnight': 'Couple Guests Exclusive — Solo Camp',
        'cabin': 'Solo Group'
    };
    return labels[type] || type;
}

// New Booking Modal Functions
function openNewBookingModal() {
    const modal = document.getElementById('newBookingModal');
    const overlay = document.getElementById('newBookingOverlay');
    
    // Set minimum date to today
    const today = new Date().toISOString().split('T')[0];
    const checkIn = document.getElementById('newBookingCheckIn');
    const checkOut = document.getElementById('newBookingCheckOut');
    if (checkIn) {
        checkIn.min = today;
        checkIn.value = today;
    }
    if (checkOut) {
        checkOut.min = new Date(Date.now() + 86400000).toISOString().split('T')[0];
        checkOut.value = checkOut.min;
    }
    
    if (modal && overlay) {
        modal.classList.add('open');
        overlay.classList.add('open');
    }
}

function updateAdminGuestLimits(event) {
    const limits = {
        tent_overnight: [1, 15],
        overnight: [2, 2],
        cabin: [3, 10]
    };
    const input = document.getElementById('newBookingGuests');
    const [min, max] = limits[event.target.value] || [1, 15];
    if (!input) return;
    input.min = min;
    input.max = max;
    input.value = min;
}

function closeNewBookingModal() {
    const modal = document.getElementById('newBookingModal');
    const overlay = document.getElementById('newBookingOverlay');
    
    if (modal) modal.classList.remove('open');
    if (overlay) overlay.classList.remove('open');
    
    // Reset form
    document.getElementById('newBookingForm')?.reset();
}

async function handleNewBooking(e) {
    e.preventDefault();
    
    const booking = {
        name: document.getElementById('newBookingName').value,
        email: document.getElementById('newBookingEmail').value,
        phone: document.getElementById('newBookingPhone').value,
        stayType: document.getElementById('newBookingStayType').value,
        checkIn: document.getElementById('newBookingCheckIn').value,
        checkOut: document.getElementById('newBookingCheckOut').value || '',
        guests: parseInt(document.getElementById('newBookingGuests').value) || 1,
        vehicles: parseInt(document.getElementById('newBookingVehicles').value) || 0,
        notes: document.getElementById('newBookingNotes').value || '',
        status: 'pending'
    };
    
    try {
        const res = await fetch('/api/admin/bookings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(booking)
        });
        
        if (!res.ok) {
            throw new Error(await getApiError(res, 'Failed to create booking'));
        }
        
        const result = await res.json();
        showToast('Booking created successfully', 'success');
        closeNewBookingModal();
        
        // Refresh current page data
        if (currentPage === 'dashboard') {
            loadStats();
        } else if (currentPage === 'bookings') {
            loadAllBookings();
        } else if (currentPage === 'calendar') {
            if (result.booking) allBookings.unshift(result.booking);
            renderCalendar();
        }
    } catch (err) {
        showToast('Failed to create booking: ' + err.message, 'error');
    }
}

function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    
    const toast = document.createElement('div');
    toast.className = `toast toast--${type}`;
    const messageElement = document.createElement('span');
    messageElement.className = 'toast__message';
    messageElement.textContent = message;
    toast.appendChild(messageElement);
    
    container.appendChild(toast);
    
    setTimeout(() => {
        toast.style.animation = 'slideIn 0.3s ease reverse';
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

function exportBookings() {
    const csvValue = value => {
        let text = String(value ?? '');
        if (/^[=+\-@]/.test(text)) text = `'${text}`;
        return `"${text.replace(/"/g, '""')}"`;
    };
    const csv = [
        ['ID', 'Name', 'Email', 'Phone', 'Stay Type', 'Check In', 'Check Out', 'Guests', 'Vehicles', 'Est. Total', 'Notes', 'Status', 'Created'].join(','),
        ...allBookings.map(b => [
            b.id, b.name, b.email, b.phone, b.stayType, b.checkIn, b.checkOut || '', b.guests, b.vehicles || '', b.totalPrice ?? '', b.notes || '', b.status, b.createdAt
        ].map(csvValue).join(','))
    ].join('\n');
    
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bookings-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    
    showToast('Bookings exported', 'success');
}

function viewUser(id) {
    const user = allUsers.find(item => String(item.id) === String(id));
    if (!user) return showToast('User not found', 'error');
    navigateTo('bookings', { load: false });
    currentFilter = 'all';
    const userBookings = allBookings.filter(booking => String(booking.userId) === String(id));
    renderAllBookings(userBookings);
    showToast(`${user.firstName || ''} ${user.lastName || ''}: ${userBookings.length} booking${userBookings.length === 1 ? '' : 's'}`, 'info');
}

async function sendEmail(bookingId) {
    try {
        const res = await fetch(`/api/admin/bookings/${bookingId}/send-email`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
        
        const result = await res.json();
        
        if (!res.ok) {
            throw new Error(result.error || 'Failed to send email');
        }
        
        showToast(`Email sent successfully to booking ${bookingId}`, 'success');
    } catch (err) {
        console.error('Send email error:', err);
        showToast('Failed to send email: ' + (err.message || 'Unknown error - check server configuration'), 'error');
    }
}

function openNewBookingForDate(dateStr) {
    openNewBookingModal();
    const checkIn = document.getElementById('newBookingCheckIn');
    const checkOut = document.getElementById('newBookingCheckOut');
    if (checkIn) {
        checkIn.value = dateStr;
    }
    if (checkOut && new Date(dateStr) > new Date()) {
        const nextDay = new Date(dateStr);
        nextDay.setDate(nextDay.getDate() + 1);
        checkOut.value = nextDay.toISOString().split('T')[0];
    }
    showToast(`Creating booking for ${formatDate(dateStr)}`, 'info');
}

// Admin Shopping Order Functions (API-based)
let allAdminOrders = [];
let allAdminProducts = [];
let shoppingListenersAttached = false;

async function loadAdminProducts() {
    const tbody = document.getElementById('productAdminTableBody');
    if (!tbody) return;
    try {
        const response = await fetch('/api/admin/products');
        if (!response.ok) throw new Error(await getApiError(response, 'Failed to load products'));
        allAdminProducts = (await response.json()).products || [];
        renderAdminProducts();
    } catch (error) {
        tbody.innerHTML = `<tr><td colspan="6">${escapeHtml(error.message)}</td></tr>`;
    }
}

function renderAdminProducts() {
    const tbody = document.getElementById('productAdminTableBody');
    if (!tbody) return;
    if (!allAdminProducts.length) {
        tbody.innerHTML = '<tr><td colspan="6">No products found</td></tr>';
        return;
    }
    tbody.innerHTML = allAdminProducts.map(product => `
        <tr class="${product.active ? '' : 'product-row--inactive'}">
            <td><div class="product-admin-name"><img src="${escapeHtml(product.image || '/img/icons/campdalisanlogo.png')}" onerror="this.src='/img/icons/campdalisanlogo.png'" alt=""><span>${escapeHtml(product.name)}</span></div></td>
            <td>${escapeHtml(product.category)}</td>
            <td>₱${Number(product.price).toLocaleString()}</td>
            <td class="${Number(product.stock) === 0 ? 'product-stock--empty' : ''}">${Number(product.stock)}</td>
            <td>${product.active ? (product.inStock ? 'Active' : 'Out of stock') : 'Hidden'}</td>
            <td><button class="btn btn-ghost btn-sm" onclick="openProductEditor(${product.id})">Edit</button>
                ${product.active ? `<button class="btn btn-ghost btn-sm" onclick="deactivateProduct(${product.id})">Hide</button>` : ''}
                <button class="btn btn-danger btn-sm" onclick="deleteProduct(${product.id})">Delete</button></td>
        </tr>`).join('');
}

function openProductEditor(productId = null) {
    const product = productId == null ? null : allAdminProducts.find(item => Number(item.id) === Number(productId));
    document.getElementById('productEditorTitle').textContent = product ? 'Edit Product' : 'Add Product';
    document.getElementById('productEditorId').value = product?.id || '';
    document.getElementById('productName').value = product?.name || '';
    document.getElementById('productCategory').value = product?.category || '';
    document.getElementById('productPrice').value = product?.price ?? '';
    document.getElementById('productOriginalPrice').value = product?.originalPrice ?? '';
    document.getElementById('productStock').value = product?.stock ?? 0;
    document.getElementById('productImage').value = product?.image || '';
    document.getElementById('productImageFile').value = '';
    document.getElementById('productDescription').value = product?.description || '';
    document.getElementById('productBadge').value = product?.badge || '';
    document.getElementById('productBadgeColor').value = product?.badgeColor || '';
    document.getElementById('productActive').checked = product ? Boolean(product.active) : true;
    document.getElementById('productEditorOverlay').classList.add('open');
    document.getElementById('productEditorModal').classList.add('open');
}

function closeProductEditor() {
    document.getElementById('productEditorOverlay')?.classList.remove('open');
    document.getElementById('productEditorModal')?.classList.remove('open');
    document.getElementById('productEditorForm')?.reset();
}

async function saveProduct(event) {
    event.preventDefault();
    const id = document.getElementById('productEditorId').value;
    const imageFile = document.getElementById('productImageFile').files[0];
    if (imageFile && imageFile.size > 2 * 1024 * 1024) return showToast('Product image must be smaller than 2 MB', 'error');
    const product = {
        name: document.getElementById('productName').value,
        category: document.getElementById('productCategory').value,
        price: document.getElementById('productPrice').value,
        originalPrice: document.getElementById('productOriginalPrice').value,
        stock: document.getElementById('productStock').value,
        image: document.getElementById('productImage').value,
        description: document.getElementById('productDescription').value,
        badge: document.getElementById('productBadge').value,
        badgeColor: document.getElementById('productBadgeColor').value,
        active: document.getElementById('productActive').checked
    };
    try {
        if (imageFile) {
            product.imageData = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = () => reject(new Error('Unable to read the selected product image'));
                reader.readAsDataURL(imageFile);
            });
        }
        const response = await fetch(id ? `/api/admin/products/${id}` : '/api/admin/products', {
            method: id ? 'PUT' : 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(product)
        });
        if (!response.ok) throw new Error(await getApiError(response, 'Failed to save product'));
        closeProductEditor();
        await loadAdminProducts();
        showToast(id ? 'Product updated' : 'Product created', 'success');
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function deactivateProduct(id) {
    if (!confirm('Hide this product from the public shop?')) return;
    const response = await fetch(`/api/admin/products/${id}`, { method: 'DELETE' });
    if (!response.ok) return showToast(await getApiError(response, 'Failed to hide product'), 'error');
    await loadAdminProducts();
    showToast('Product hidden', 'success');
}

async function deleteProduct(id) {
    const product = allAdminProducts.find(item => Number(item.id) === Number(id));
    if (!product || !confirm(`Permanently delete “${product.name}”? This cannot be undone.`)) return;
    const response = await fetch(`/api/admin/products/${id}/permanent`, { method: 'DELETE' });
    if (!response.ok) return showToast(await getApiError(response, 'Failed to delete product'), 'error');
    await loadAdminProducts();
    showToast('Product permanently deleted', 'success');
}

window.openProductEditor = openProductEditor;
window.deactivateProduct = deactivateProduct;
window.deleteProduct = deleteProduct;

async function loadShoppingCarts() {
    const list = document.getElementById('cartList');
    if (!list) return;

    list.innerHTML = '<div class="empty-state"><div class="empty-state__icon">🛒</div><h3 class="empty-state__title">Loading...</h3></div>';
    loadAdminProducts();

    try {
        const res = await fetch('/api/admin/orders');
        if (!res.ok) throw new Error(await getApiError(res, 'Failed to load orders'));
        const data = await res.json();
        allAdminOrders = data.orders || [];
        renderShoppingCarts(allAdminOrders);
        updateShoppingStats(allAdminOrders);
        document.getElementById('sidebarCartCount').textContent = allAdminOrders.length;

        if (!shoppingListenersAttached) {
            shoppingListenersAttached = true;
            const searchInput = document.getElementById('orderSearchInput');
            if (searchInput) {
                searchInput.addEventListener('input', (e) => {
                    const q = e.target.value.toLowerCase();
                    const filtered = allAdminOrders.filter(o =>
                        o.id?.toLowerCase().includes(q) ||
                        o.email?.toLowerCase().includes(q) ||
                        (o.items || []).some(i => i.name?.toLowerCase().includes(q))
                    );
                    renderShoppingCarts(filtered);
                });
            }
            document.getElementById('refreshCartBtn')?.addEventListener('click', loadShoppingCarts);
            document.getElementById('cartFilterSelect')?.addEventListener('change', (e) => {
                filterCarts(e.target.value);
            });
            document.getElementById('cartDetailClose')?.addEventListener('click', closeCartDetailModal);
            document.getElementById('cartDetailOverlay')?.addEventListener('click', closeCartDetailModal);
        }
    } catch (err) {
        console.error('Error loading orders:', err);
        list.innerHTML = '<div class="empty-state"><div class="empty-state__icon">⚠️</div><h3 class="empty-state__title">Error loading</h3></div>';
    }
}

function renderShoppingCarts(orders) {
    const list = document.getElementById('cartList');
    if (!list) return;

    if (!orders.length) {
        list.innerHTML = '<div class="empty-state"><div class="empty-state__icon">🛒</div><h3 class="empty-state__title">No orders found</h3><p class="empty-state__desc">Customer orders will appear here.</p></div>';
        return;
    }

    list.innerHTML = orders.map(order => {
        const items = order.items || [];
        const itemCount = items.reduce((sum, item) => sum + item.qty, 0);
        const statusClass = `cart-card--${order.status || 'pending'}`;

        return `
        <div class="cart-card ${statusClass}" data-id="${order.id}">
            <div class="cart-card__header">
                <div class="cart-card__id">${order.id}</div>
                <span class="cart-card__status cart-card__status--${order.status || 'pending'}">${order.status || 'pending'}</span>
            </div>
            <div class="cart-card__body">
                <div class="cart-card__info">
                    <div class="cart-card__info-item">
                        <span class="cart-card__label">Customer</span>
                        <span class="cart-card__value">${escapeHtml(order.email)}</span>
                    </div>
                    <div class="cart-card__info-item">
                        <span class="cart-card__label">Items</span>
                        <span class="cart-card__value">${itemCount} product${itemCount !== 1 ? 's' : ''}</span>
                    </div>
                    <div class="cart-card__info-item">
                        <span class="cart-card__label">Total</span>
                        <span class="cart-card__value cart-card__value--price">₱${Number(order.total || 0).toLocaleString()}</span>
                    </div>
                    <div class="cart-card__info-item">
                        <span class="cart-card__label">Date</span>
                        <span class="cart-card__value">${order.createdAt ? new Date(order.createdAt).toLocaleDateString() : 'N/A'}</span>
                    </div>
                </div>
                <div class="cart-card__items-preview">
                    ${items.slice(0, 3).map(item => `
                        <div class="cart-card__item">
                            <span class="cart-card__item-name">${escapeHtml(item.name || 'Product')}</span>
                            <span class="cart-card__item-qty">x${item.qty}</span>
                        </div>
                    `).join('')}
                    ${items.length > 3 ? `<div class="cart-card__item cart-card__item--more">+${items.length - 3} more</div>` : ''}
                </div>
            </div>
            <div class="cart-card__actions">
                <button class="btn btn-sm btn-primary" onclick="viewAdminOrderDetail('${order.id}')">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                        <circle cx="12" cy="12" r="3"/>
                    </svg>
                    View
                </button>
                <button class="btn btn-sm btn-ghost" onclick="sendOrderEmail('${order.id}')" title="Send order email">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
                        <polyline points="22,6 12,13 2,6"/>
                    </svg>
                    Email
                </button>
                ${order.status === 'pending' ? `
                <button class="btn btn-sm btn-success" onclick="updateAdminOrderStatus('${order.id}', 'processing')">Process</button>
                ` : ''}
                ${order.status === 'processing' ? `
                <button class="btn btn-sm btn-primary" onclick="updateAdminOrderStatus('${order.id}', 'shipped')">Ship</button>
                ` : ''}
                ${order.status === 'shipped' ? `
                <button class="btn btn-sm btn-success" onclick="updateAdminOrderStatus('${order.id}', 'delivered')">Delivered</button>
                ` : ''}
                ${order.status !== 'delivered' && order.status !== 'cancelled' ? `
                <button class="btn btn-sm btn-danger" onclick="updateAdminOrderStatus('${order.id}', 'cancelled')">Cancel</button>
                ` : ''}
                <button class="btn btn-sm btn-ghost" onclick="deleteAdminOrder('${order.id}')" style="color: #C62828;">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <polyline points="3 6 5 6 21 6"/>
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                    </svg>
                </button>
            </div>
        </div>
    `;
    }).join('');

    // Make whole card clickable (except buttons)
    const cards = list.querySelectorAll('.cart-card');
    cards.forEach(card => {
        const orderId = card.dataset.id;
        card.addEventListener('click', (e) => {
            if (!e.target.closest('button')) {
                viewAdminOrderDetail(orderId);
            }
        });
    });
}

function filterCarts(filter) {
    let filtered = allAdminOrders;
    if (filter === 'active') {
        filtered = allAdminOrders.filter(o => o.status === 'pending' || o.status === 'processing' || o.status === 'shipped');
    } else if (filter === 'completed') {
        filtered = allAdminOrders.filter(o => o.status === 'delivered' || o.status === 'cancelled');
    } else if (['pending', 'processing', 'shipped', 'delivered', 'cancelled'].includes(filter)) {
        filtered = allAdminOrders.filter(o => o.status === filter);
    }
    renderShoppingCarts(filtered);
}

function updateShoppingStats(orders) {
    const pending = orders.filter(o => o.status === 'pending').length;
    const processing = orders.filter(o => o.status === 'processing').length;
    const shipped = orders.filter(o => o.status === 'shipped').length;
    const delivered = orders.filter(o => o.status === 'delivered').length;
    const cancelled = orders.filter(o => o.status === 'cancelled').length;
    const revenue = orders
        .filter(o => o.status === 'delivered')
        .reduce((sum, o) => sum + (Number(o.total) || 0), 0);

    document.getElementById('shoppingStatOrders').textContent = orders.length;
    document.getElementById('shoppingStatPending').textContent = pending;
    document.getElementById('shoppingStatCompleted').textContent = delivered;
    document.getElementById('shoppingStatRevenue').textContent = `₱${revenue.toLocaleString()}`;
}

function viewAdminOrderDetail(orderId) {
    const order = allAdminOrders.find(o => o.id === orderId);
    if (!order) return;

    const content = document.getElementById('cartDetailContent');
    const title = document.getElementById('cartDetailTitle');
    const idLabel = document.getElementById('cartDetailId');

    if (title) title.textContent = 'Order Details';
    if (idLabel) idLabel.textContent = order.id;

    const items = order.items || [];

    const statusColors = {
        pending: '#E8B84B',
        processing: '#2196F3',
        shipped: '#9C27B0',
        delivered: '#4CAF50',
        cancelled: '#E57373'
    };

    const statuses = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];

    if (content) {
        content.innerHTML = `
            <div class="cart-detail-section">
                <h4>Customer Information</h4>
                <div class="cart-detail-customer">
                    <div class="cart-detail-field">
                        <span class="cart-detail-label">Name</span>
                        <span>${escapeHtml(`${order.firstName || ''} ${order.lastName || ''}`.trim() || '-')}</span>
                    </div>
                    <div class="cart-detail-field">
                        <span class="cart-detail-label">Email</span>
                        <span>${escapeHtml(order.email)}</span>
                    </div>
                    <div class="cart-detail-field">
                        <span class="cart-detail-label">Phone</span>
                        <span>${escapeHtml(order.phone || '-')}</span>
                    </div>
                    <div class="cart-detail-field">
                        <span class="cart-detail-label">Address</span>
                        <span>${escapeHtml(order.address || '-')}</span>
                    </div>
                    ${order.userId ? `
                    <div class="cart-detail-field">
                        <span class="cart-detail-label">User ID</span>
                        <span>${order.userId}</span>
                    </div>
                    ` : ''}
                </div>
            </div>
            <div class="cart-detail-section">
                <h4>Order Items (${items.length})</h4>
                <div class="cart-detail-items">
                    ${items.map(item => `
                        <div class="cart-detail-item">
                            <div class="cart-detail-item__info">
                                <img class="cart-detail-item__thumb" src="${item.image || '/img/icons/campdalisanlogo.png'}" alt="${escapeHtml(item.name || 'Product')}" onerror="this.onerror=null;this.src='/img/icons/campdalisanlogo.png'">
                                <div>
                                    <div class="cart-detail-item__name">${escapeHtml(item.name || 'Product')}</div>
                                    <div class="cart-detail-item__meta">₱${(item.price || 0).toLocaleString()} × ${item.qty}</div>
                                </div>
                            </div>
                            <div class="cart-detail-item__total">₱${((item.price || 0) * item.qty).toLocaleString()}</div>
                        </div>
                    `).join('')}
                </div>
            </div>
            <div class="cart-detail-section">
                <h4>Order Status</h4>
                <div class="cart-detail-status-edit">
                    <select id="orderStatusSelect" class="form-input" data-order-id="${order.id}">
                        ${statuses.map(s => `<option value="${s}" ${s === (order.status || 'pending') ? 'selected' : ''}>${s.charAt(0).toUpperCase() + s.slice(1)}</option>`).join('')}
                    </select>
                    <button id="orderStatusSaveBtn" class="btn btn-sm btn-primary" style="margin-top: var(--gap-sm);">Save Status</button>
                </div>
            </div>
            <div class="cart-detail-total">
                <span>Subtotal ₱${Number(order.subtotal || 0).toLocaleString()} + Shipping ₱${Number(order.shipping || 0).toLocaleString()}</span>
                <span class="cart-detail-total__value">₱${Number(order.total || 0).toLocaleString()}</span>
            </div>
            <div class="cart-detail-meta">
                <div class="cart-detail-meta__item">
                    <span class="cart-detail-meta__label">Order ID</span>
                    <span>${order.id}</span>
                </div>
                <div class="cart-detail-meta__item">
                    <span class="cart-detail-meta__label">Created</span>
                    <span>${order.createdAt ? new Date(order.createdAt).toLocaleString() : 'N/A'}</span>
                </div>
                <div class="cart-detail-meta__item">
                    <span class="cart-detail-meta__label">Status</span>
                    <span class="cart-detail-meta__status cart-detail-meta__status--${order.status || 'pending'}" style="background:${statusColors[order.status] || '#999'}">${order.status || 'pending'}</span>
                </div>
            </div>
        `;

        document.getElementById('orderStatusSelect')?.addEventListener('change', (e) => {
            const select = e.target;
            const newStatus = select.value;
            const statusBadge = document.querySelector('.cart-detail-meta__status');
            if (statusBadge && statusColors[newStatus]) {
                statusBadge.style.background = statusColors[newStatus];
                statusBadge.textContent = newStatus;
            }
        });

        document.getElementById('orderStatusSaveBtn')?.addEventListener('click', async () => {
            const select = document.getElementById('orderStatusSelect');
            const newStatus = select.value;
            await updateAdminOrderStatus(order.id, newStatus);
        });
    }

    const modal = document.getElementById('cartDetailModal');
    const overlay = document.getElementById('cartDetailOverlay');
    if (modal && overlay) {
        modal.classList.add('open');
        overlay.classList.add('open');
    }
}

async function updateAdminOrderStatus(orderId, status) {
    try {
        const res = await fetch(`/api/admin/orders/${orderId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status })
        });
        if (!res.ok) throw new Error(await getApiError(res, 'Failed to update order'));
        const result = await res.json();
        const sendsStatusEmail = ['processing', 'shipped', 'delivered', 'cancelled'].includes(status);
        showToast(result.emailError || `Order ${orderId} → ${status}${sendsStatusEmail ? ' · email sent' : ''}`, result.emailError ? 'warning' : 'success');
        closeCartDetailModal();
        loadShoppingCarts();
    } catch (err) {
        showToast('Update failed: ' + err.message, 'error');
    }
}

async function deleteAdminOrder(orderId) {
    if (!confirm('Delete order ' + orderId + '?')) return;
    try {
        const res = await fetch(`/api/admin/orders/${orderId}`, { method: 'DELETE' });
        if (!res.ok) throw new Error(await getApiError(res, 'Delete failed'));
        showToast('Order deleted', 'success');
        loadShoppingCarts();
        closeCartDetailModal();
    } catch (err) {
        showToast('Delete failed: ' + err.message, 'error');
    }
}

window.viewAdminOrderDetail = viewAdminOrderDetail;
window.updateAdminOrderStatus = updateAdminOrderStatus;
window.deleteAdminOrder = deleteAdminOrder;
window.loadShoppingCarts = loadShoppingCarts;
window.sendOrderEmail = sendOrderEmail;

async function sendOrderEmail(orderId) {
    try {
        const res = await fetch(`/api/admin/orders/${orderId}/send-email`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
        
        const result = await res.json();
        
        if (!res.ok) {
            throw new Error(result.error || 'Failed to send email');
        }
        
        showToast(`Email sent successfully for order ${orderId}`, 'success');
    } catch (err) {
        console.error('Send order email error:', err);
        showToast('Failed to send email: ' + (err.message || 'Unknown error - check server configuration'), 'error');
    }
}

function closeCartDetailModal() {
    const modal = document.getElementById('cartDetailModal');
    const overlay = document.getElementById('cartDetailOverlay');
    if (modal) modal.classList.remove('open');
    if (overlay) overlay.classList.remove('open');
    if (overlay) overlay.setAttribute('aria-hidden', 'true');
}
