const Order = require('../models/Order');
const Address = require('../models/Address');
const Cart = require('../models/Cart');
const Inventory = require('../models/Inventory');
const ManagementOperation = require('../models/ManagementOperation');
const AuditLog = require('../models/AuditLog');
const { isEligible } = require('./ageVerificationService');
const { getCustomerRecord, cartItems } = require('./cartService');
const { claimOperation, executeChange, insertEvent, durable } = require('./managementOperationService');
const { runTransaction } = require('../config/transactions');
const { notifyCustomer, notifyAdministrator } = require('./notificationService');
const payment = require('./paymentSimulationService');
const generateOrderId = require('../utils/generateOrderId');
const { paginated } = require('../utils/pagination');
const ApiError = require('../utils/apiError');

const limit = BigInt(Number.MAX_SAFE_INTEGER);
const visibleDemoOrder = { mode: 'simulated', workflow: { $in: ['ready', 'cancelling', 'managing'] } };
const customerOrderFilter = (customer) => ({ ...visibleDemoOrder, customer });
const orderSummaryFields = 'orderId status paymentStatus totalPaise currency mode createdAt updatedAt';
const retryError = () => new ApiError(503, 'The demonstration is still being processed. Retry with the same Idempotency-Key.');

function requireSandbox(_request, _response, next) {
  if (process.env.DEMO_CHECKOUT_ENABLED !== 'true' || !['development', 'test'].includes(process.env.NODE_ENV)) {
    throw new ApiError(403, 'Demonstration checkout is disabled.');
  }
  next();
}

async function checkoutPlan(user, addressId) {
  const [address, cart] = await Promise.all([
    Address.findOne({ _id: addressId, user: user._id }).select('state').lean(), getCustomerRecord(Cart, user._id),
  ]);
  if (!address) throw new ApiError(404, 'Address not found.');
  if (!cart.items.length) throw new ApiError(409, 'The cart is empty.');
  const lines = await cartItems(cart);
  if (lines.some(({ available }) => !available)) {
    throw new ApiError(409, 'The cart contains unavailable items.');
  }
  const subtotal = lines.reduce((sum, line) => sum + BigInt(line.lineTotalPaise), 0n);
  if (subtotal > limit) throw new ApiError(409, 'The demo total exceeds the safe paise range.');
  const items = lines.map(({ product, quantity }) => ({
    product: product._id, name: product.name, sku: product.sku, volumeMl: product.volumeMl, quantity, unitPricePaise: product.pricePaise,
  }));
  const totals = { subtotalPaise: Number(subtotal), totalPaise: Number(subtotal), discountPaise: 0, deliveryChargePaise: 0, currency: 'INR' };
  const deliveryAddress = {
    recipientName: 'Fictional Demo Recipient', phoneNumber: '+910000000000', line1: 'Demo address for an academic simulation',
    city: 'Fictional Demo City', state: address.state, postalCode: '000000', country: 'IN',
  };
  const hasAlcohol = lines.some(({ product }) => product.classification === 'alcoholic');
  const eligible = await isEligible({ dateOfBirth: user.dateOfBirth, state: address.state });
  return { cart: cart._id, cartVersion: cart.__v, items, totals, deliveryAddress, educationalNotice: hasAlcohol && !eligible };
}

async function preview(user, addressId) {
  const { items, totals, deliveryAddress, educationalNotice } = await checkoutPlan(user, addressId);
  return { demonstration: true, mode: 'simulated', items, ...totals, deliveryAddress, educationalNotice };
}

function moveStock(operation, orderId, line, mode) {
  const quantity = BigInt(line.quantity);
  const completing = mode === 'complete';
  const reserving = mode === 'reserve';
  const delta = completing ? 0n : reserving ? -quantity : quantity;
  const adjustmentType = `demo-${mode}`;
  return executeChange({
    Model: Inventory, selector: { product: line.product }, product: { _id: line.product, sku: line.sku },
    customer: operation.customer ?? operation.orderPlan.customer, order: orderId, action: adjustmentType,
    key: `${adjustmentType}:${operation._id}:${line.product}`, input: { reason: `Simulated order ${adjustmentType}.`, quantity: line.quantity },
    adjust(stock) {
      const available = BigInt(stock.availableStock) + delta;
      const reserved = BigInt(stock.reservedStock) + (reserving ? quantity : -quantity);
      if (available < 0n || available > limit || reserved < 0n || reserved > limit) {
        if (!reserving) throw retryError();
        throw new ApiError(409, 'Available demo stock changed. Refresh the cart and try again.');
      }
      return {
        previousValue: stock.availableStock, updatedValue: Number(available), adjustmentType,
        changes: { availableStock: Number(available), reservedStock: Number(reserved) },
      };
    },
  });
}

async function finish(operation, values) {
  await ManagementOperation.collection.updateOne({ _id: operation._id, state: 'pending' }, {
    $set: { ...values, updatedAt: new Date() },
  }, durable);
}

function reject(operation, error) {
  return finish(operation, { state: 'rejected', failureStatus: error.statusCode, failureMessage: error.message });
}

async function unlockCart(operation, clear = false) {
  const { cart, cartVersion } = operation.orderPlan;
  const filter = { _id: cart, customer: operation.customer, checkoutOperation: operation._id };
  if (clear) {
    await Cart.collection.updateOne({ ...filter, __v: cartVersion }, {
      $set: { items: [], updatedAt: new Date() }, $unset: { checkoutOperation: '' }, $inc: { __v: 1 },
    }, durable);
  }
  await Cart.collection.updateOne(filter, { $unset: { checkoutOperation: '' } }, durable);
}

async function reserveOrderStock(operation) {
  const reserved = [];
  for (const line of operation.orderPlan.items) {
    try {
      await moveStock(operation, operation._id, line, 'reserve');
      reserved.push(line);
    } catch (error) {
      if (!(error instanceof ApiError) || error.statusCode !== 409) throw error;
      for (const previous of reserved) await moveStock(operation, operation._id, previous, 'release');
      await unlockCart(operation);
      await reject(operation, error);
      return false;
    }
  }
  return true;
}

async function insertOrder(operation, session = null) {
  const { _id, customer, orderPlan: plan } = operation;
  const paid = plan.paymentOutcome === 'success';
  const failed = plan.paymentOutcome === 'failure';
  const status = paid ? 'confirmed' : failed ? 'cancelled' : 'pending';
  const changedAt = operation.createdAt;
  const record = new Order({
    _id, customer, orderId: generateOrderId(_id), items: plan.items, deliveryAddress: plan.deliveryAddress, ...plan.totals,
    status, paymentStatus: payment.statuses[plan.paymentOutcome], workflow: 'creating',
    statusHistory: [{ status: 'pending', changedAt, changedBy: customer }, ...(status === 'pending' ? [] : [{ status, changedAt, changedBy: customer }])],
    cancellation: failed ? { reason: 'Simulated payment failed.', cancelledAt: changedAt } : undefined,
  });
  try {
    return await record.save(session ? { session } : durable.writeConcern);
  } catch (error) {
    if (session || error.code !== 11000) throw error;
    return Order.findOne({ _id, customer }).orFail();
  }
}

async function resumeCreation(operation) {
  const { _id, customer, orderPlan: plan } = operation;
  const filter = { _id, customer };
  let order = await Order.findOne(filter);
  if (!order) {
    const locked = await Cart.collection.updateOne({ _id: plan.cart, customer, $or: [
      { checkoutOperation: _id }, { __v: plan.cartVersion, checkoutOperation: null },
    ] }, { $set: { checkoutOperation: _id } }, durable);
    if (!locked.matchedCount) {
      order = await Order.findOne(filter);
      if (!order) {
        await reject(operation, new ApiError(409, 'The cart changed or another checkout is in progress. Refresh and retry.'));
        return;
      }
    }
  }
  const keepCart = plan.paymentOutcome === 'failure';
  if (!order) {
    if (!keepCart && !await reserveOrderStock(operation)) return;
  }
  await Promise.all([Order.init(), payment.initialize()]);
  order = await runTransaction(async session => {
    const saved = await Order.findOne(filter).session(session) ?? await insertOrder(operation, session);
    await payment.createPayment(saved, plan.paymentOutcome, _id, session);
    return saved;
  });
  await unlockCart(operation, !keepCart);
  await notifyCustomer(customer, {
    type: 'order', title: 'Demonstration order recorded', message: `Simulated order ${order.orderId} recorded a ${plan.paymentOutcome} payment outcome.`,
    eventKey: `demo-order:${_id}`,
  });
  await notifyAdministrator('orders', { type: 'order', title: 'Demonstration order recorded', message: `Order ${order.orderId} was recorded.`, eventKey: `admin-demo-order:${_id}` });
  await Order.collection.updateOne({ ...filter, workflow: 'creating' }, {
    $set: { workflow: 'ready', updatedAt: new Date() }, $inc: { __v: 1 },
  }, durable);
  await finish(operation, { state: 'succeeded', result: { order: order._id } });
}

async function resumeCancellation(operation) {
  const { _id, administrator, orderPlan: { orderId, reason } } = operation;
  const customer = operation.customer ?? operation.orderPlan.customer;
  const actor = administrator ?? customer;
  const filter = { _id: orderId, customer, mode: 'simulated' };
  const eligible = operation.orderAction === 'admin-void' ? { status: 'pending', paymentStatus: 'pending' }
    : { status: { $in: administrator ? ['pending', 'confirmed', 'processing', 'shipped'] : ['pending', 'confirmed'] } };
  await Order.collection.updateOne({ ...filter, ...eligible, workflow: 'ready' }, {
    $set: { cancellationOperation: _id, workflow: 'cancelling', updatedAt: new Date() }, $inc: { __v: 1 },
  }, durable);
  const order = await Order.collection.findOne({ ...filter, cancellationOperation: _id });
  if (!order) {
    await reject(operation, new ApiError(409, 'This demonstration order cannot be cancelled.'));
    return;
  }
  if (order.status !== 'cancelled') {
    for (const line of order.items) await moveStock(operation, orderId, line, 'release');
    await runTransaction(async session => {
      const paymentStatus = await payment.cancelPayment(order, _id, reason, session);
      const now = new Date();
      await Order.collection.updateOne({ ...filter, workflow: 'cancelling', cancellationOperation: _id }, {
        $set: { status: 'cancelled', paymentStatus, workflow: 'ready', updatedAt: now, cancellation: { reason, cancelledAt: now, cancelledBy: actor } },
        $push: { statusHistory: { status: 'cancelled', changedAt: now, changedBy: actor } }, $inc: { __v: 1 },
      }, session ? { session } : durable);
    });
  }
  const completed = await Order.collection.findOne(filter);
  const outcome = completed.paymentStatus;
  if (administrator) {
    const voiding = operation.orderAction === 'admin-void';
    await insertEvent(AuditLog, _id, {
      administrator, reason, action: voiding ? 'payment.void' : 'order.cancel', targetType: voiding ? 'Payment' : 'Order',
      targetId: voiding ? operation.orderPlan.paymentId : orderId, outcome: 'success', createdAt: completed.cancellation.cancelledAt,
      before: voiding ? { status: 'pending' } : { status: completed.statusHistory.at(-2)?.status },
      after: voiding ? { status: outcome } : { status: 'cancelled', paymentStatus: outcome },
    });
  }
  await notifyCustomer(customer, {
    type: 'order', title: 'Demonstration order cancelled', message: `Simulated order ${order.orderId} was cancelled. Its simulated payment was ${outcome}.`,
    eventKey: `demo-cancel:${_id}`,
  });
  await notifyAdministrator('orders', { type: 'order', title: 'Demonstration order cancelled', message: `Order ${order.orderId} was cancelled.`, eventKey: `admin-demo-cancel:${_id}` });
  await finish(operation, { state: 'succeeded', result: { order: orderId } });
}

const transitions = { confirmed: ['processing'], processing: ['shipped', 'delivered'], shipped: ['delivered'] };
const paidStatuses = ['paid', 'partially_refunded'];

async function acquireAdminOrder(operation) {
  const { _id, orderAction, orderPlan: { orderId, status } } = operation;
  for (let attempt = 0; attempt < 8; attempt++) {
    const order = await Order.collection.findOne({ _id: orderId, mode: 'simulated' });
    if (order?.workflow === 'managing' && order.adminOperation.id.equals(_id)) return order;
    if (!await ManagementOperation.exists({ _id, state: 'pending' })) return null;
    const eligible = order && paidStatuses.includes(order.paymentStatus) && (orderAction === 'admin-refund'
      ? order.status !== 'cancelled' : transitions[order.status]?.includes(status));
    if (order?.workflow !== 'ready' || !eligible) {
      await reject(operation, new ApiError(409, 'This simulated order or payment transition is unavailable.'));
      return null;
    }
    const locked = await Order.collection.findOneAndUpdate({ _id: orderId, workflow: 'ready', __v: order.__v }, {
      $set: { workflow: 'managing', adminOperation: { id: _id, beforeStatus: order.status, beforePaymentStatus: order.paymentStatus } },
      $inc: { __v: 1 },
    }, { ...durable, returnDocument: 'after' });
    if (locked) return locked;
  }
  throw retryError();
}

async function unlockAdminOrder(orderId, operationId) {
  await Order.collection.updateOne({ _id: orderId, workflow: 'managing', 'adminOperation.id': operationId }, {
    $set: { workflow: 'ready' }, $unset: { adminOperation: '' }, $inc: { __v: 1 },
  }, durable);
}

async function resumeAdminChange(operation) {
  const { _id, administrator, orderAction, orderPlan } = operation;
  const { orderId, reason, amountPaise, paymentId } = orderPlan;
  const locked = await acquireAdminOrder(operation);
  if (!locked) return;
  const marker = locked.adminOperation;
  const isRefund = orderAction === 'admin-refund';
  const filter = { _id: orderId, workflow: 'managing', 'adminOperation.id': _id, 'adminOperation.appliedAt': { $exists: false } };
  if (!marker.appliedAt) {
    const now = new Date();
    if (isRefund) {
      try {
        await runTransaction(async session => {
          const result = await payment.adjustPayment(orderId, _id, reason, { amountPaise, session });
          await Order.collection.updateOne(filter, {
            $set: { paymentStatus: result.status, 'adminOperation.appliedAt': now, updatedAt: now }, $inc: { __v: 1 },
          }, session ? { session } : durable);
        });
      } catch (error) {
        if (!(error instanceof ApiError) || error.statusCode !== 409) throw error;
        await reject(operation, error);
        await unlockAdminOrder(orderId, _id);
        return;
      }
    } else {
      if (orderPlan.status === 'delivered') {
        for (const line of locked.items) await moveStock(operation, orderId, line, 'complete');
      }
      await Order.collection.updateOne(filter, {
        $set: { status: orderPlan.status, 'adminOperation.appliedAt': now, updatedAt: now },
        $push: { statusHistory: { status: orderPlan.status, changedAt: now, changedBy: administrator } }, $inc: { __v: 1 },
      }, durable);
    }
  }
  const current = await Order.collection.findOne({ _id: orderId, 'adminOperation.id': _id });
  if (!current) return;
  const before = { status: isRefund ? marker.beforePaymentStatus : marker.beforeStatus };
  const after = isRefund ? { status: current.paymentStatus, amountPaise } : { status: current.status };
  await insertEvent(AuditLog, _id, {
    administrator, action: isRefund ? 'payment.refund' : 'order.status', targetType: isRefund ? 'Payment' : 'Order',
    targetId: isRefund ? paymentId : orderId, reason, before, after, outcome: 'success', createdAt: current.adminOperation.appliedAt,
  });
  await notifyCustomer(current.customer, {
    type: 'order', title: isRefund ? 'Simulated refund recorded' : 'Demonstration order status changed',
    message: `Order ${current.orderId} has ${isRefund ? 'a simulated refund' : `advanced to ${current.status} in the demonstration`}.`, eventKey: `demo-admin:${_id}`,
  });
  await finish(operation, { state: 'succeeded', result: { order: orderId } });
  await unlockAdminOrder(orderId, _id);
}

function resume(operation) {
  if (operation.orderAction === 'create') return resumeCreation(operation);
  if (['admin-status', 'admin-refund'].includes(operation.orderAction)) return resumeAdminChange(operation);
  return resumeCancellation(operation);
}

async function operate(user, key, action, input, buildPlan) {
  try {
    const store = ManagementOperation.collection;
    const admin = action.startsWith('admin-');
    let operation = await claimOperation(admin ? { administrator: user._id } : { customer: user._id }, key, { scope: 'demo-order', action, input });
    if (operation.state === 'pending' && !operation.orderPlan) {
      let proposal;
      try {
        proposal = { orderAction: action, orderPlan: await buildPlan() };
      } catch (error) {
        if (!(error instanceof ApiError) || error.statusCode >= 500) throw error;
        proposal = { state: 'rejected', failureStatus: error.statusCode, failureMessage: error.message };
      }
      await store.updateOne({ _id: operation._id, state: 'pending', orderPlan: { $exists: false } }, {
        $set: { ...proposal, updatedAt: new Date() },
      }, durable);
      operation = await store.findOne({ _id: operation._id });
    }
    if (operation.state === 'pending') {
      await resume(operation);
      operation = await store.findOne({ _id: operation._id });
    }
    if (operation.state === 'rejected') throw new ApiError(operation.failureStatus, operation.failureMessage);
    if (!operation.result) throw retryError();
    if (admin) {
      await unlockAdminOrder(operation.result.order, operation._id);
      return await administrativeOrder(operation.result.order);
    }
    return await ownedOrder(user._id, operation.result.order);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    console.error('Demonstration order could not finish:', error.name);
    throw retryError();
  }
}

function create(user, input, key) {
  return operate(user, key, 'create', input, async () => ({ ...await checkoutPlan(user, input.addressId), paymentOutcome: input.paymentOutcome }));
}

function cancel(user, orderId, reason, key) {
  return operate(user, key, 'cancel', { orderId, reason }, async () => {
    await ownedOrder(user._id, orderId);
    return { orderId, reason };
  });
}

function administer(user, orderId, action, input, key) {
  return operate(user, key, action, { orderId, ...input }, async () => {
    const order = await administrativeOrder(orderId);
    return { orderId, customer: order.customer, ...input };
  });
}

async function administrativeOrder(id) {
  const order = await Order.findOne({ ...visibleDemoOrder, _id: id }).select('-__v').lean();
  if (!order) throw new ApiError(404, 'Demonstration order not found.');
  return { ...order, demonstration: true };
}

async function ownedOrder(customer, id) {
  const order = await Order.findOne({ ...customerOrderFilter(customer), _id: id }).select('-__v').lean();
  if (!order) throw new ApiError(404, 'Demonstration order not found.');
  return { ...order, demonstration: true };
}

function orderOwner(id) {
  return Order.findOne({ ...visibleDemoOrder, _id: id }).select('customer').lean();
}

async function list(customer, page) {
  const filter = customerOrderFilter(customer);
  const [items, total] = await Promise.all([
    Order.find(filter).select(orderSummaryFields).sort({ createdAt: -1, _id: -1 }).skip(page.skip).limit(page.limit).lean(),
    Order.countDocuments(filter),
  ]);
  return paginated(items, page, total);
}

async function recoverDemoOrders() {
  const operations = ManagementOperation.collection.find({ state: 'pending', orderAction: { $exists: true } });
  for await (const operation of operations) {
    try {
      await resume(operation);
    } catch (error) {
      console.error('Unable to recover a demonstration order:', error.name);
    }
  }
  const locked = Order.collection.find({ workflow: 'managing' }, { projection: { 'adminOperation.id': 1 } });
  for await (const order of locked) {
    const id = order.adminOperation?.id;
    if (id && await ManagementOperation.exists({ _id: id, state: { $in: ['succeeded', 'rejected'] } })) await unlockAdminOrder(order._id, id);
  }
}

module.exports = { requireSandbox, preview, create, cancel, ownedOrder, orderOwner, list, recoverDemoOrders, customerOrderFilter, visibleDemoOrder, administer, administrativeOrder };
