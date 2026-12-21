/* DriveNow — page behaviour (vanilla JS, no dependencies) */
(() => {
    'use strict';

    const $ = (sel, root = document) => root.querySelector(sel);
    const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const scrollBehavior = () => (reducedMotion.matches ? 'auto' : 'smooth');

    const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
    const dateFmt = new Intl.DateTimeFormat('en-GB', {
        weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
    });
    const shortDateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

    /** Current trip, set after a valid search. */
    let trip = null;
    /** Car the visitor chose before entering trip details; reopened after search. */
    let pendingCar = null;

    /* ── Footer year ───────────────────────────────────────── */
    const yearEl = $('[data-year]');
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());

    /* ── Mobile navigation ─────────────────────────────────── */
    const menuToggle = $('[data-menu-toggle]');
    const mobileNav = $('#mobile-nav');
    const menuIcon = $('[data-menu-icon] use');

    function setMenu(open, { returnFocus = false } = {}) {
        if (!menuToggle || !mobileNav) return;
        menuToggle.setAttribute('aria-expanded', String(open));
        mobileNav.hidden = !open;
        menuIcon?.setAttribute('href', open ? '#i-x' : '#i-menu');
        if (!open && returnFocus) menuToggle.focus();
    }

    menuToggle?.addEventListener('click', () => {
        setMenu(menuToggle.getAttribute('aria-expanded') !== 'true');
    });

    mobileNav?.addEventListener('click', (e) => {
        if (e.target.closest('a')) setMenu(false);
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && menuToggle?.getAttribute('aria-expanded') === 'true') {
            setMenu(false, { returnFocus: true });
        }
    });

    window.matchMedia('(min-width: 1024px)').addEventListener('change', (e) => {
        if (e.matches) setMenu(false);
    });

    /* ── Active section in navigation (scroll spy) ─────────── */
    const navLinks = $$('.primary-nav__link, .mobile-nav__link');
    const spySections = [...new Set(navLinks.map((a) => a.getAttribute('href')))]
        .map((id) => $(id))
        .filter(Boolean);

    if ('IntersectionObserver' in window && spySections.length) {
        const visible = new Map();
        const spy = new IntersectionObserver((entries) => {
            entries.forEach((entry) => visible.set(entry.target.id, entry.isIntersecting));
            const current = spySections.find((s) => visible.get(s.id));
            navLinks.forEach((a) => {
                if (current && a.getAttribute('href') === `#${current.id}`) a.setAttribute('aria-current', 'true');
                else a.removeAttribute('aria-current');
            });
        }, { rootMargin: '-45% 0px -50% 0px' });
        spySections.forEach((s) => spy.observe(s));
    }

    /* ── Booking form ──────────────────────────────────────── */
    const form = $('[data-booking-form]');
    const fields = {
        pickupLocation: $('#pickup-location'),
        dropoffLocation: $('#dropoff-location'),
        pickupAt: $('#pickup-at'),
        returnAt: $('#return-at'),
    };
    const statusEl = $('[data-booking-status]');

    const pad = (n) => String(n).padStart(2, '0');
    const toLocalInput = (d) =>
        `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const parseLocal = (value) => (value ? new Date(value) : null);

    function setDefaultDates() {
        const now = new Date();
        const pickup = new Date(now);
        pickup.setDate(pickup.getDate() + 1);
        pickup.setHours(10, 0, 0, 0);
        const ret = new Date(pickup);
        ret.setDate(ret.getDate() + 3);

        const minNow = new Date(now);
        minNow.setSeconds(0, 0);
        fields.pickupAt.min = toLocalInput(minNow);
        fields.pickupAt.value = toLocalInput(pickup);
        fields.returnAt.min = toLocalInput(pickup);
        fields.returnAt.value = toLocalInput(ret);
    }

    function rentalDays(start, end) {
        return Math.max(1, Math.ceil((end - start) / 86_400_000));
    }

    const validators = {
        pickupLocation: () => (fields.pickupLocation.value.trim() ? '' : 'Enter a pick-up location.'),
        pickupAt: () => {
            const start = parseLocal(fields.pickupAt.value);
            if (!start || Number.isNaN(start.getTime())) return 'Choose a pick-up date and time.';
            if (start.getTime() < Date.now() - 5 * 60_000) return 'Pick-up must be in the future.';
            return '';
        },
        returnAt: () => {
            const end = parseLocal(fields.returnAt.value);
            if (!end || Number.isNaN(end.getTime())) return 'Choose a return date and time.';
            const start = parseLocal(fields.pickupAt.value);
            if (start && end <= start) return 'Return must be after pick-up.';
            return '';
        },
    };

    function showError(name, message) {
        const input = fields[name];
        const errorEl = $(`#${input.id}-error`);
        if (message) {
            input.setAttribute('aria-invalid', 'true');
            errorEl.innerHTML = '<svg class="icon icon--sm" aria-hidden="true"><use href="#i-alert"/></svg>';
            errorEl.append(document.createTextNode(message));
            errorEl.hidden = false;
        } else {
            input.removeAttribute('aria-invalid');
            errorEl.textContent = '';
            errorEl.hidden = true;
        }
        return !message;
    }

    const validateField = (name) => showError(name, validators[name]());

    function validateAll() {
        const invalid = Object.keys(validators).filter((name) => !validateField(name));
        if (invalid.length) fields[invalid[0]].focus();
        return invalid.length === 0;
    }

    if (form) {
        setDefaultDates();

        // Re-validate a field on change only once it has shown an error (no nagging while typing).
        Object.keys(validators).forEach((name) => {
            const input = fields[name];
            const recheck = () => {
                if (input.getAttribute('aria-invalid') === 'true') validateField(name);
            };
            input.addEventListener('input', recheck);
            input.addEventListener('blur', () => {
                if (input.value) validateField(name);
            });
        });

        // Keep return after pick-up when pick-up moves.
        fields.pickupAt.addEventListener('change', () => {
            const start = parseLocal(fields.pickupAt.value);
            if (!start) return;
            fields.returnAt.min = fields.pickupAt.value;
            const end = parseLocal(fields.returnAt.value);
            if (!end || end <= start) {
                const next = new Date(start);
                next.setDate(next.getDate() + 1);
                fields.returnAt.value = toLocalInput(next);
            }
            if (fields.returnAt.getAttribute('aria-invalid') === 'true') validateField('returnAt');
        });

        // Swap locations.
        const swapBtn = $('[data-swap]');
        swapBtn?.addEventListener('click', () => {
            const { pickupLocation: a, dropoffLocation: b } = fields;
            [a.value, b.value] = [b.value, a.value];
            swapBtn.classList.toggle('is-swapped');
            if (a.getAttribute('aria-invalid') === 'true') validateField('pickupLocation');
            statusEl.textContent = 'Pick-up and drop-off locations swapped.';
        });

        form.addEventListener('submit', (e) => {
            e.preventDefault();
            if (!validateAll()) {
                statusEl.textContent = '';
                return;
            }

            const start = parseLocal(fields.pickupAt.value);
            const end = parseLocal(fields.returnAt.value);
            const pickup = fields.pickupLocation.value.trim();
            trip = {
                pickup,
                dropoff: fields.dropoffLocation.value.trim() || pickup,
                start,
                end,
                days: rentalDays(start, end),
            };

            renderTrip();
            statusEl.textContent = `Showing prices for ${plural(trip.days, 'day')}.`;

            if (pendingCar) {
                const car = pendingCar;
                pendingCar = null;
                openCarDialog(car);
            } else {
                $('#fleet').scrollIntoView({ behavior: scrollBehavior() });
                $('#fleet-title').focus({ preventScroll: true });
            }
        });
    }

    const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

    /** Scroll to the booking panel and focus the first field that still needs input. */
    function gotoBooking() {
        if (!form) return;
        setMenu(false);
        form.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
        const target = Object.keys(validators).map((n) => fields[n]).find((f) => !f.value) || fields.pickupLocation;
        target.focus({ preventScroll: true });
    }

    $$('[data-goto-booking]').forEach((el) =>
        el.addEventListener('click', (e) => {
            e.preventDefault();
            gotoBooking();
        }),
    );

    /* ── Fleet: trip summary & totals ──────────────────────── */
    const cars = $$('[data-car]');
    const tripBar = $('[data-trip-bar]');

    function renderTrip() {
        if (!trip || !tripBar) return;
        $('[data-trip-route]', tripBar).textContent =
            trip.dropoff === trip.pickup ? `${trip.pickup} (return to same location)` : `${trip.pickup} → ${trip.dropoff}`;
        $('[data-trip-dates]', tripBar).textContent = `${shortDateFmt.format(trip.start)} – ${shortDateFmt.format(trip.end)}`;
        $('[data-trip-days]', tripBar).textContent = plural(trip.days, 'day');
        tripBar.hidden = false;

        cars.forEach((car) => {
            const total = Number(car.dataset.price) * trip.days;
            const el = $('[data-car-total]', car);
            el.innerHTML = '';
            const label = document.createElement('span');
            label.textContent = `Total for ${plural(trip.days, 'day')}`;
            const value = document.createElement('strong');
            value.textContent = money.format(total);
            el.append(label, value);
            el.hidden = false;
        });
    }

    /* ── Fleet: category filter ────────────────────────────── */
    const chips = $$('.chip[data-filter]');
    const fleetMeta = $('[data-fleet-meta]');
    const emptyState = $('[data-empty-state]');

    const inCategory = (car, cat) => cat === 'all' || car.dataset.category.split(' ').includes(cat);

    chips.forEach((chip) => {
        const count = cars.filter((car) => inCategory(car, chip.dataset.filter)).length;
        const countEl = $('.chip__count', chip);
        if (countEl) countEl.textContent = String(count);
    });

    function applyFilter(cat) {
        let shown = 0;
        cars.forEach((car) => {
            const match = inCategory(car, cat);
            car.hidden = !match;
            if (match) shown += 1;
        });
        chips.forEach((chip) => chip.setAttribute('aria-pressed', String(chip.dataset.filter === cat)));

        const label = cat === 'all' ? '' : ` in ${cat[0].toUpperCase()}${cat.slice(1)}`;
        fleetMeta.textContent = shown ? `Showing ${plural(shown, 'car')}${label}` : `No cars${label}`;

        emptyState.hidden = shown !== 0;
        if (!shown) $('[data-empty-category]', emptyState).textContent = cat;
    }

    $$('[data-filter]').forEach((btn) =>
        btn.addEventListener('click', () => {
            applyFilter(btn.dataset.filter);
            // Coming from the empty state's button: return focus to the filter group.
            if (!btn.classList.contains('chip')) $('.chip[data-filter="all"]')?.focus();
        }),
    );

    /* ── Rental review dialog ──────────────────────────────── */
    const dialog = $('[data-car-dialog]');
    let lastTrigger = null;

    function openCarDialog(car) {
        if (!dialog) return;
        const name = car.dataset.name;
        const price = Number(car.dataset.price);
        const img = $('img', car);

        const media = $('[data-dialog-media]', dialog);
        let dialogImg = $('img', media);
        if (!dialogImg) {
            dialogImg = document.createElement('img');
            dialogImg.width = 512;
            dialogImg.height = 512;
            media.append(dialogImg);
        }
        dialogImg.src = img.currentSrc || img.src;
        dialogImg.alt = img.alt;
        $('[data-dialog-name]', dialog).textContent = name;
        $('[data-dialog-rate]', dialog).textContent = `${money.format(price)} per day`;

        const hasTrip = Boolean(trip);
        $$('[data-trip-only]', dialog).forEach((el) => (el.hidden = !hasTrip));
        $$('[data-no-trip-only]', dialog).forEach((el) => (el.hidden = hasTrip));

        if (hasTrip) {
            $('[data-dialog-pickup]', dialog).textContent = `${trip.pickup}, ${dateFmt.format(trip.start)}`;
            $('[data-dialog-return]', dialog).textContent = `${trip.dropoff}, ${dateFmt.format(trip.end)}`;
            $('[data-dialog-days]', dialog).textContent = plural(trip.days, 'day');
            $('[data-dialog-total]', dialog).textContent = money.format(price * trip.days);
        }

        dialog.dataset.carName = name;
        if (!dialog.open) dialog.showModal();
        const primary = $(hasTrip ? 'a.btn--primary' : '[data-dialog-add-trip]', dialog);
        primary?.focus();
    }

    function closeDialog({ restoreFocus = true } = {}) {
        if (!dialog?.open) return;
        dialog.close();
        if (restoreFocus) lastTrigger?.focus();
    }

    $$('[data-select-car]').forEach((btn) =>
        btn.addEventListener('click', () => {
            lastTrigger = btn;
            openCarDialog(btn.closest('[data-car]'));
        }),
    );

    if (dialog) {
        $$('[data-dialog-close]', dialog).forEach((btn) => btn.addEventListener('click', () => closeDialog()));

        // Click on the backdrop closes the dialog.
        dialog.addEventListener('click', (e) => {
            if (e.target === dialog) closeDialog();
        });

        // Native Esc close: put focus back on the card that opened it.
        dialog.addEventListener('close', () => {
            if (lastTrigger && document.activeElement === document.body) lastTrigger.focus();
        });

        const toBooking = () => {
            pendingCar = cars.find((c) => c.dataset.name === dialog.dataset.carName) || null;
            closeDialog({ restoreFocus: false });
            gotoBooking();
            if (pendingCar && statusEl) {
                statusEl.textContent = `Add your trip details to continue with the ${pendingCar.dataset.name}.`;
            }
        };
        $('[data-dialog-add-trip]', dialog)?.addEventListener('click', toBooking);
        $('[data-dialog-edit]', dialog)?.addEventListener('click', toBooking);
    }
})();
