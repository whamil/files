window.readApiResponse = async (response) => {
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) return response.json();

    const body = await response.text();
    if (body.trimStart().startsWith('<!DOCTYPE') || body.trimStart().startsWith('<html')) {
        throw new Error('The server returned a webpage instead of API data. Restart the CampDalisan server and try again.');
    }
    throw new Error(body || `Unexpected server response (${response.status})`);
};

(async () => {
    if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map(registration => registration.unregister()));
    }
    if ('caches' in window) {
        const cacheNames = await caches.keys();
        await Promise.all(
            cacheNames.filter(name => name.startsWith('campdalisan-')).map(name => caches.delete(name))
        );
    }
})().catch(() => {});
