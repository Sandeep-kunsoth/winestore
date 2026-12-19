function demonstrationInvoice(order) {
  const { orderId, items, deliveryAddress, paymentStatus, currency, subtotalPaise, discountPaise, deliveryChargePaise, totalPaise, createdAt } = order;
  return {
    title: 'Winestore demonstration invoice', demonstration: true, mode: 'simulated',
    notice: 'Academic simulation only. Invalid for commercial, tax, payment or delivery use.',
    invoiceReference: `DEMO-INV-${orderId.slice(5)}`, orderId, issuedAt: createdAt,
    items: items.map(({ name, sku, quantity, unitPricePaise }) => ({
      name, sku, quantity, unitPricePaise, lineTotalPaise: Number(BigInt(quantity) * BigInt(unitPricePaise)),
    })),
    deliveryAddress, paymentStatus, currency, subtotalPaise, discountPaise, deliveryChargePaise, totalPaise,
  };
}

module.exports = demonstrationInvoice;
