const assert = require('node:assert/strict');
const { test } = require('node:test');
const fixture = require('./customerFixtures')();
const { request, address } = fixture;
const { Cart, Wishlist, Product, Inventory, Address, Notification, Review, StateRegulation, User } = fixture.models;

let drink;
let wine;
let savedAddress;
let otherAddress;
let ticket;

test('guests can browse the catalog and public reviews while customer routes enforce role checks', async () => {
  drink = await Product.findOne({ sku: 'DEMO-CD-001' });
  wine = await Product.findOne({ sku: 'DEMO-IW-001' });
  await request(`/products/${drink._id}`, { access: null });
  await request(`/products/${drink._id}/reviews`, { access: null });
  for (const path of ['/cart', '/wishlist', '/addresses', '/users/dashboard', '/users/recently-viewed', '/notifications', '/support/tickets']) {
    await request(path, { access: null }, 401);
  }
  await request('/cart', { access: fixture.adminLogin.access }, 403);
  await request('/users/dashboard', { access: fixture.adminLogin.access }, 403);
});

test('cart CRUD merges products and preserves inventory under concurrent updates', async () => {
  const id = String(drink._id);
  const before = await Inventory.findOne({ product: id }).lean();
  const carts = await Promise.all([request('/cart'), request('/cart')]);
  assert.equal(carts[0]._id, carts[1]._id);
  assert.equal(await Cart.countDocuments({ customer: fixture.customer._id }), 1);
  await Promise.all(Array.from({ length: 5 }, () => request('/cart/items', { method: 'POST', body: { productId: id, quantity: 1 } }, 201)));
  let data = await request('/cart');
  assert.equal(data.items.length, 1);
  assert.equal(data.items[0].quantity, 5);
  assert.equal(data.subtotalPaise, drink.pricePaise * 5);
  assert.equal((await request('/cart', { access: fixture.otherLogin.access })).items.length, 0);
  for (const quantity of [0, -1, 1.5, '2']) await request(`/cart/items/${id}`, { method: 'PATCH', body: { quantity } }, 400);
  await request('/cart/items', { method: 'POST', body: { productId: id, quantity: 1, pricePaise: 1 } }, 400);
  await request(`/cart/items/${id}`, { method: 'PATCH', body: { quantity: before.availableStock + 1 } }, 409);
  data = await request(`/cart/items/${id}`, { method: 'PATCH', body: { quantity: 2 } });
  assert.equal(data.items[0].quantity, 2);
  drink.pricePaise += 33;
  await drink.save();
  assert.equal((await request('/cart')).subtotalPaise, drink.pricePaise * 2);
  drink.isActive = false;
  await drink.save();
  assert.equal((await request('/cart')).items[0].available, false);
  assert.equal((await request(`/cart/items/${id}`, { method: 'DELETE' })).itemCount, 0);
  drink.isActive = true;
  await drink.save();
  await request('/cart/items', { method: 'POST', body: { productId: id, quantity: 1 } }, 201);
  assert.equal((await request('/cart', { method: 'DELETE' })).itemCount, 0);
  assert.deepEqual(await Inventory.findById(before._id).lean(), before);
});

test('demo cart changes stay available while wishlists remain durable and remove inactive products', async () => {
  const productId = String(wine._id);
  await StateRegulation.updateOne({ _id: fixture.rule._id }, { $set: { verified: false } });
  try {
    await request('/cart/items', { method: 'POST', body: { productId, quantity: 1 } }, 201);
    await request('/cart', { method: 'DELETE' });
    const bodies = await Promise.all([1, 2].map(() => request('/wishlist/items', { method: 'POST', body: { productId } })));
    assert.equal(bodies[1].items.length, 1);
    assert.equal(await Wishlist.countDocuments({ customer: fixture.customer._id }), 1);
    assert.equal((await request('/wishlist', { access: (await fixture.session(fixture.customer)).access })).items.length, 1);
    assert.equal((await request('/wishlist', { access: fixture.otherLogin.access })).items.length, 0);
  } finally {
    await StateRegulation.updateOne({ _id: fixture.rule._id }, { $set: { verified: true } });
  }
  wine.isActive = false;
  await wine.save();
  assert.equal((await request('/wishlist')).items[0].available, false);
  assert.equal((await request(`/wishlist/items/${productId}`, { method: 'DELETE' })).items.length, 0);
  wine.isActive = true;
  await wine.save();
  await request('/wishlist/items', { method: 'POST', body: { productId } });
  assert.equal((await request('/wishlist', { method: 'DELETE' })).items.length, 0);
});

test('address CRUD validates PINs, protects ownership, and keeps at most one default concurrently', async () => {
  const post = (body, access = fixture.login.access, status = 201) => request('/addresses', { method: 'POST', body, access }, status);
  await post(address({ postalCode: '000000' }), fixture.login.access, 400);
  await post(address({ user: fixture.other._id }), fixture.login.access, 400);
  savedAddress = await post(address({ isDefault: true }));
  const work = await post(address({ addressType: 'work' }));
  otherAddress = await post(address(), fixture.otherLogin.access);
  assert.equal(savedAddress.phoneNumber, '+919876543210');
  assert.equal((await request(`/addresses/${savedAddress._id}`)).landmark, 'Fictional Landmark');
  await request(`/addresses/${otherAddress._id}`, {}, 404);
  await request(`/addresses/${otherAddress._id}`, { method: 'PATCH', body: { city: 'Wrong Owner' } }, 404);
  await request(`/addresses/${otherAddress._id}/default`, { method: 'PATCH' }, 404);
  await request(`/addresses/${otherAddress._id}`, { method: 'DELETE' }, 404);
  await request(`/addresses/${savedAddress._id}`, { method: 'PATCH', body: { city: 'Updated Fixture City' } });
  await Promise.all([savedAddress._id, work._id].map((id) => request(`/addresses/${id}/default`, { method: 'PATCH' }, [200, 409])));
  assert.equal(await Address.countDocuments({ user: fixture.customer._id, isDefault: true }), 1);
  await request(`/addresses/${work._id}`, { method: 'DELETE' });
  assert.equal((await request('/addresses')).length, 1);
});

test('reviews are owner-controlled and published ratings reflect concurrent updates and moderation', async () => {
  const path = `/products/${drink._id}/reviews`;
  await request(path, { method: 'POST', body: { rating: 3.5 } }, 400);
  await request(path, { method: 'POST', body: { rating: 5, comment: '<b>unsafe markup</b>' } }, 400);
  const [own, other] = await Promise.all([
    request(path, { method: 'POST', body: { rating: 4, comment: 'Fictional product review' } }, 201),
    request(path, { method: 'POST', body: { rating: 2 }, access: fixture.otherLogin.access }, 201),
  ]);
  await request(path, { method: 'POST', body: { rating: 3 } }, 409);
  await request(`/reviews/${other._id}`, { method: 'PATCH', body: { rating: 3 } }, 404);
  await request(`/reviews/${own._id}`, { method: 'PATCH', body: { moderationStatus: 'published' } }, 400);
  await Promise.all([
    request(`/reviews/${own._id}`, { method: 'PATCH', body: { rating: 5 } }),
    request(`/reviews/${other._id}`, { method: 'PATCH', body: { rating: 3 }, access: fixture.otherLogin.access }),
  ]);
  const updated = await request(`/products/${drink._id}`, { access: null });
  assert.equal(updated.averageRating, 4);
  assert.equal(updated.reviewCount, 2);
  const hidden = await Review.findById(other._id);
  hidden.moderationStatus = 'rejected';
  await hidden.save();
  const published = await request(path, { access: null });
  assert.deepEqual(published.items.map(({ _id }) => _id), [own._id]);
  assert.ok(!Object.hasOwn(published.items[0], 'user'));
  const matches = await request(`/products?minRating=4.5&q=${drink.sku}`, { access: null });
  assert.equal(matches.items[0].averageRating, 5);
  assert.deepEqual((await request('/users/reviews')).items.map(({ _id }) => _id), [own._id]);
  await request(`/reviews/${other._id}`, { method: 'DELETE', access: fixture.otherLogin.access });
  const resubmitted = await request(path, { method: 'POST', body: { rating: 1 }, access: fixture.otherLogin.access }, 201);
  assert.equal(resubmitted._id, other._id);
  assert.equal(resubmitted.moderationStatus, 'rejected');
  await request(`/reviews/${own._id}`, { method: 'DELETE' });
  assert.equal((await request(`/products/${drink._id}`, { access: null })).reviewCount, 0);
});

test('recently viewed history is limited, deduplicated, ordered and owner scoped', async () => {
  await fixture.restartServer();
  const products = await Product.find({ isActive: true }).select('_id').sort({ sku: 1 }).limit(22).lean();
  for (const product of products) await request(`/users/recently-viewed/${product._id}`, { method: 'POST' });
  const promoted = await request(`/users/recently-viewed/${products[4]._id}`, { method: 'POST' });
  assert.equal(promoted.length, 20);
  assert.equal(promoted[0]._id, String(products[4]._id));
  assert.equal(new Set(promoted.map(({ _id }) => _id)).size, 20);
  const inactive = await Product.findById(products[4]._id);
  inactive.isActive = false;
  await inactive.save();
  assert.ok((await request('/users/recently-viewed')).every(({ _id }) => _id !== String(inactive._id)));
  inactive.isActive = true;
  await inactive.save();
  assert.deepEqual(await request('/users/recently-viewed', { access: fixture.otherLogin.access }), []);
  assert.deepEqual(await request('/users/recently-viewed', { method: 'DELETE' }), []);
});

test('support conversations and notifications enforce ownership and remain visible in the dashboard', async () => {
  ticket = await request('/support/tickets', { method: 'POST', body: { subject: 'Fictional order question', category: 'order', message: 'Test help request.' } }, 201);
  assert.match(ticket.ticketNumber, /^SUP-/);
  await request(`/support/tickets/${ticket._id}`, { access: fixture.otherLogin.access }, 404);
  await request(`/support/tickets/${ticket._id}/reply`, { method: 'POST', access: fixture.otherLogin.access, body: { message: 'Unauthorized reply' } }, 404);
  const updated = await request(`/support/tickets/${ticket._id}/reply`, { method: 'POST', body: { message: 'Fictional follow-up.' } }, 201);
  assert.equal(updated.replies[0].message, 'Fictional follow-up.');
  await request(`/support/tickets/${ticket._id}/close`, { method: 'PATCH' });
  await request(`/support/tickets/${ticket._id}/reply`, { method: 'POST', body: { message: 'Closed-ticket reply' } }, 409);
  assert.equal((await request('/support/tickets')).items[0].status, 'closed');

  const administratorAlert = await Notification.create({ user: fixture.admin._id, type: 'inventory', title: 'Admin stock', message: 'Admin fixture.' });
  const foreign = await Notification.create({ user: fixture.other._id, type: 'general', title: 'Private notification', message: 'Other account.' });
  const own = (await request('/notifications')).items.find(({ type }) => type === 'support');
  assert.ok(own);
  await request(`/notifications/${foreign._id}/read`, { method: 'PATCH' }, 404);
  await request(`/notifications/${administratorAlert._id}`, { method: 'DELETE' }, 404);
  await request(`/notifications/${own._id}/read`, { method: 'PATCH' });
  await request('/notifications/read-all', { method: 'PATCH' });
  assert.equal((await request('/notifications/unread-count')).count, 0);
  await request(`/notifications/${own._id}`, { method: 'DELETE' });
  assert.ok((await request('/notifications')).items.every(({ _id }) => _id !== own._id));
  const dashboard = await request('/users/dashboard');
  assert.equal(dashboard.profile.email, fixture.customer.email);
  assert.equal(dashboard.addresses[0]._id, savedAddress._id);
  assert.equal(dashboard.supportTicketSummary.closed, 1);
  assert.equal(dashboard.unreadNotifications, 0);
  assert.equal(dashboard.cartItemCount, 0);
  assert.deepEqual(dashboard.recentOrders, []);
});

test('profile edits reauthenticate sensitive changes and deactivation revokes every session', async () => {
  await request('/users/profile', { method: 'PATCH', body: { role: 'admin' } }, 400);
  await request('/users/profile', { method: 'PATCH', body: { emailVerified: false } }, 400);
  await request('/users/profile', { method: 'PATCH', body: { mobileNumber: '9876543211' } }, 400);
  const edited = await request('/users/profile', { method: 'PATCH', body: {
    fullName: 'Fictional Updated Name', mobileNumber: '9876543211', currentPassword: fixture.password,
    profileImage: 'https://example.test/avatar.png',
  } });
  assert.equal(edited.mobileNumber, '+919876543211');
  assert.equal(edited.profileImage, 'https://example.test/avatar.png');
  assert.ok(!Object.hasOwn(edited, 'passwordHash'));
  const second = await fixture.session(fixture.customer);
  await request('/users/profile', { method: 'DELETE', body: { currentPassword: 'wrong password' } }, 401);
  const deactivated = await request('/users/profile', { method: 'DELETE', details: true, body: { currentPassword: fixture.password } });
  assert.match(deactivated.headers.get('set-cookie'), /^winestore_refresh=;/);
  await request('/users/profile', {}, 401);
  await request('/cart', { access: second.access }, 401);
  await request('/auth/refresh', { method: 'POST', access: null, headers: {
    Origin: process.env.FRONTEND_URL, 'X-CSRF-Protection': '1', Cookie: `winestore_refresh=${second.refresh}`,
  } }, 403);
  const account = await User.findById(fixture.customer._id).select('+refreshSessions');
  assert.equal(account.status, 'deactivated');
  assert.equal(account.refreshSessions.length, 0);
  assert.ok(await Address.exists({ _id: savedAddress._id, user: account._id }));
});
