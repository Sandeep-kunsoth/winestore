const cart = require('../services/cartService');
const send = require('../utils/apiResponse');

async function get(request, response) {
  return send(response, 200, { message: 'Cart retrieved.', data: await cart.getCart(request.user._id) });
}

function change(add) {
  return async (request, response) => {
    const productId = add ? request.input.productId : request.catalogId;
    const data = await cart.changeItem(request.user._id, productId, request.input.quantity, {
      add, authorize: async () => {},
    });
    return send(response, add ? 201 : 200, { message: 'Cart updated.', data });
  };
}

async function remove(request, response) {
  const data = await cart.removeItem(request.user._id, request.catalogId);
  return send(response, 200, { message: 'Cart updated.', data });
}

module.exports = { get, change, remove };
